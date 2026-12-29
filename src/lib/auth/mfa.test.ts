import { beforeEach, describe, expect, it, vi } from "vitest"

import { FakeSupabaseAuth, GOOD_CODE } from "./testing/fake-supabase-auth"

// La logica attorno alle chiamate MFA (fattori a metà tolti, codice sbagliato
// distinto da errore tecnico, sostituzione, azzeramento), con un Supabase
// finto che applica le regole vere: vedi testing/fake-supabase-auth.ts.

let supabase = new FakeSupabaseAuth()
const userId = supabase.userId
let codes = 0

vi.mock("@/lib/prisma", () => ({
  prisma: {
    mfaRecoveryCode: {
      count: async () => codes,
      deleteMany: async () => {
        const count = codes
        codes = 0
        return { count }
      },
    },
  },
}))
vi.mock("@/lib/supabase/admin-client", () => ({ createAdminClient: () => supabase.admin() }))
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => supabase.client() }))
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => undefined }) }))

function jwt(payload: Record<string, unknown>): string {
  const b64 = (s: string) => Buffer.from(s).toString("base64url")
  return `${b64('{"alg":"HS256"}')}.${b64(JSON.stringify(payload))}.sig`
}

vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "finta")

const {
  adminHasVerifiedFactor,
  adminRemoveAllFactors,
  adminRemoveOtherFactors,
  adminResetSecondFactor,
  adminSecondFactor,
  beginTotpEnrollment,
  decodeJwtPayload,
  newFactorName,
  sessionLevelOf,
  verifiedTotpFactor,
  verifyTotpCode,
} = await import("./mfa")

const client = () => supabase.client() as never

beforeEach(() => {
  supabase = new FakeSupabaseAuth()
  supabase.open("password")
  codes = 0
})

describe("livello della sessione dal JWT", () => {
  it("legge aal e session_id dal payload, senza verificarne la firma (lo ha già fatto getUser)", async () => {
    const token = jwt({ aal: "aal2", session_id: "s-1", sub: "u1" })
    expect(decodeJwtPayload(token)).toMatchObject({ aal: "aal2", session_id: "s-1" })
    expect(await sessionLevelOf(client())).toEqual({ aal: "aal1", sessionId: "s1" })
  })

  it("senza sessione, o con token rotto, è aal1", async () => {
    supabase.session = null
    expect(await sessionLevelOf(client())).toEqual({ aal: "aal1", sessionId: null })
    expect(decodeJwtPayload("solo-una-parte")).toBeNull()
    expect(decodeJwtPayload("x.y")).toBeNull()
  })
})

describe("il Supabase finto applica le regole vere", () => {
  it("nome duplicato rifiutato, anche con aal2", async () => {
    supabase.addFactor("IAD Portale")
    supabase.session!.aal = "aal2"
    expect(await supabase.client().auth.mfa.enroll({ friendlyName: "IAD Portale" })).toMatchObject({
      error: { code: "mfa_factor_name_conflict" },
    })
  })

  it("con un fattore verificato, collegare e togliere chiedono aal2", async () => {
    const old = supabase.addFactor("vecchia")
    const { mfa } = supabase.client().auth
    expect(await mfa.enroll({ friendlyName: "nuova" })).toMatchObject({ error: { code: "insufficient_aal" } })
    expect(await mfa.unenroll({ factorId: old.id })).toMatchObject({ error: { code: "insufficient_aal" } })
    supabase.session!.aal = "aal2"
    expect(await mfa.enroll({ friendlyName: "nuova" })).toMatchObject({ error: null })
    expect(await mfa.unenroll({ factorId: old.id })).toMatchObject({ error: null })
  })
})

describe("iscrizione e verifica", () => {
  it("iniziare l'iscrizione toglie i fattori rimasti a metà e ne crea uno nuovo", async () => {
    const stale = supabase.addFactor("a metà", "unverified")
    const start = await beginTotpEnrollment(client())
    expect(start?.qrCode.startsWith("data:image/svg+xml")).toBe(true)
    const ids = supabase.factors.map((f) => f.id)
    expect(ids).toEqual([start?.factorId])
    expect(ids).not.toContain(stale.id)
  })

  it("il fattore verificato è quello che conta; un codice sbagliato è «wrong-code», non un errore", async () => {
    expect(await verifiedTotpFactor(client())).toBeNull()
    const start = await beginTotpEnrollment(client())
    expect(await verifyTotpCode(client(), start!.factorId, "000000")).toBe("wrong-code")
    expect(await verifiedTotpFactor(client())).toBeNull()
    expect(await verifyTotpCode(client(), start!.factorId, GOOD_CODE)).toBe("ok")
    expect(await verifiedTotpFactor(client())).toMatchObject({ id: start!.factorId })
  })

  it("nome con data e ora di Roma, diverso a ogni collegamento", () => {
    expect(newFactorName(new Date("2026-12-29T15:04:05.678Z"))).toBe("IAD Portale 29/12/2026, 16:04:05,678")
    expect(newFactorName(new Date(1000))).not.toBe(newFactorName(new Date(1001)))
  })
})

describe("sostituire l'app", () => {
  it("con aal2: si collega la nuova, poi si toglie la vecchia; resta la nuova", async () => {
    const old = supabase.addFactor("IAD Portale")
    supabase.session = { ...supabase.session!, aal: "aal2", factorId: old.id }
    const start = await beginTotpEnrollment(client())
    expect(start).not.toBeNull()
    expect(await verifyTotpCode(client(), start!.factorId, GOOD_CODE)).toBe("ok")
    // Per un momento sono due: vale l'ultima collegata
    expect(await verifiedTotpFactor(client())).toMatchObject({ id: start!.factorId })
    expect(await adminRemoveOtherFactors(userId, start!.factorId)).toBe(1)
    expect(supabase.verified.map((f) => f.id)).toEqual([start!.factorId])
    expect(supabase.session?.aal).toBe("aal2")
  })

  it("con aal1 (codice di recupero) riesce solo dopo aver tolto la vecchia con la service role", async () => {
    supabase.addFactor("IAD Portale")
    expect(await beginTotpEnrollment(client())).toBeNull()
    expect(await adminRemoveAllFactors(userId)).toBe(1)
    const start = await beginTotpEnrollment(client())
    expect(await verifyTotpCode(client(), start!.factorId, GOOD_CODE)).toBe("ok")
  })

  it("tolta la vecchia e lasciato a metà: con la sola password serve ancora un codice di recupero", async () => {
    supabase.addFactor("IAD Portale")
    codes = 7
    await adminRemoveAllFactors(userId)
    expect(await adminSecondFactor(client(), userId)).toMatchObject({ factor: null, passed: false, due: true })
  })

  it("admin nuovo o azzerato (né app né codici): può iscriversi", async () => {
    expect(await adminSecondFactor(client(), userId)).toMatchObject({ factor: null, passed: false, due: false })
  })
})

describe("azzeramento da parte dell'altro admin", () => {
  it("dopo, l'admin ha zero fattori e zero codici", async () => {
    supabase.addFactor("a")
    supabase.addFactor("b", "unverified")
    codes = 6
    expect(await adminHasVerifiedFactor(userId)).toBe(true)
    expect(await adminResetSecondFactor(userId)).toEqual({ factorsRemoved: 2, codesRemoved: 6 })
    expect(supabase.factors).toEqual([])
    expect(codes).toBe(0)
    expect(await adminHasVerifiedFactor(userId)).toBe(false)
  })
})
