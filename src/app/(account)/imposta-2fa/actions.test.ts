import { beforeEach, describe, expect, it, vi } from "vitest"

import { FakeSupabaseAuth, GOOD_CODE } from "@/lib/auth/testing/fake-supabase-auth"

// «Collega l'app» e «Collega di nuovo l'app» dall'inizio alla fine, con le
// regole vere di Supabase: con aal2, con un codice di recupero, da zero.

let supabase = new FakeSupabaseAuth()
const state = {
  codes: 0,
  recoveryPass: false,
  blocked: false,
  attempts: [] as boolean[],
  failures: [] as string[],
  successes: 0,
  notices: [] as { replaced: boolean }[],
}

vi.mock("@/lib/auth/require-admin", () => ({
  requireAdminFirstFactor: async () => ({ userId: supabase.userId }),
}))
vi.mock("@/lib/supabase/admin-client", () => ({ createAdminClient: () => supabase.admin() }))
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => supabase.client() }))
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }))
vi.mock("@/lib/auth/mfa-recovery-pass", async (original) => ({
  ...(await original<object>()),
  recoveryPassKey: () => Buffer.alloc(0),
  verifyRecoveryPass: () => state.recoveryPass,
}))
vi.mock("@/lib/auth/recovery-codes", () => ({
  countUnusedRecoveryCodes: async () => state.codes,
  deleteRecoveryCodes: async () => 0,
  issueRecoveryCodes: async () => {
    state.codes = 8
    return Array.from({ length: 8 }, (_, i) => `NUOV-000${i}`)
  },
}))
vi.mock("@/lib/audit/log-audit", () => ({ logAudit: async () => {} }))
vi.mock("@/lib/auth/attempt-key", () => ({
  sessionAttemptKey: async () => ({ kind: "LOGIN", email: "a@b.it", ip: "1" }),
}))
vi.mock("@/lib/auth/login-attempts", () => ({
  TOO_MANY_ATTEMPTS_MESSAGE: "Troppi tentativi",
  attemptsBlockedUntil: async () => (state.blocked ? new Date() : null),
  recordLoginAttempt: async (_key: unknown, success: boolean) => void state.attempts.push(success),
}))
vi.mock("@/lib/auth/admin-logins", () => ({
  recordAdminFailure: async (_id: string, outcome: string) => void state.failures.push(outcome),
  recordAdminSuccess: async () => void (state.successes += 1),
  notifySecondFactorEnrolled: async (n: { replaced: boolean }) => void state.notices.push(n),
}))
vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "finta")

const { startSecondFactorEnrollment, completeSecondFactorEnrollment } = await import("./actions")

async function enroll(removeOldApp = false) {
  const start = await startSecondFactorEnrollment({ removeOldApp })
  if (!start.ok || !start.data) throw new Error(start.ok ? "vuoto" : start.error)
  const factorId = start.data.factorId
  return { factorId, done: await completeSecondFactorEnrollment({ factorId, code: GOOD_CODE }) }
}

beforeEach(() => {
  supabase = new FakeSupabaseAuth()
  supabase.open("password")
  Object.assign(state, {
    codes: 0,
    recoveryPass: false,
    blocked: false,
    attempts: [],
    failures: [],
    successes: 0,
    notices: [],
  })
})

describe("collegare l'app del secondo fattore", () => {
  it("admin nuovo: otto codici, riga negli Accessi, avviso agli admin", async () => {
    const { factorId, done } = await enroll()
    expect(done).toMatchObject({ ok: true, data: { recoveryCodes: { length: 8 } } })
    expect(supabase.verified.map((f) => f.id)).toEqual([factorId])
    expect(state.successes).toBe(1)
    expect(state.notices).toMatchObject([{ replaced: false }])
  })

  it("«Collega di nuovo l'app» con aal2: vale solo la nuova, otto codici nuovi", async () => {
    const old = supabase.addFactor("IAD Portale")
    supabase.session = { ...supabase.session!, aal: "aal2", factorId: old.id }
    state.codes = 3
    const { factorId, done } = await enroll()
    expect(done.ok).toBe(true)
    expect(supabase.verified.map((f) => f.id)).toEqual([factorId])
    expect(state.codes).toBe(8)
    expect(state.notices).toMatchObject([{ replaced: true }])
  })

  it("con un codice di recupero: la vecchia si toglie solo dopo un sì, poi stesso giro", async () => {
    supabase.addFactor("IAD Portale")
    state.recoveryPass = true
    state.codes = 7
    expect(await startSecondFactorEnrollment({ removeOldApp: false })).toMatchObject({ ok: false })
    expect(supabase.verified).toHaveLength(1)

    const { factorId, done } = await enroll(true)
    expect(done.ok).toBe(true)
    expect(supabase.verified.map((f) => f.id)).toEqual([factorId])
    expect(supabase.session?.aal).toBe("aal2")
    expect(state.codes).toBe(8)
  })

  it("con la sola password non si sostituisce niente, nemmeno chiedendolo", async () => {
    supabase.addFactor("IAD Portale")
    expect(await startSecondFactorEnrollment({ removeOldApp: true })).toMatchObject({ ok: false })
    expect(supabase.verified).toHaveLength(1)
    // App già tolta e codici ancora da usare: vale lo stesso
    supabase.factors = []
    state.codes = 7
    expect(await startSecondFactorEnrollment({ removeOldApp: false })).toMatchObject({ ok: false })
  })

  it("un codice sbagliato conta nei tentativi; da bloccati non si prova più", async () => {
    const start = await startSecondFactorEnrollment({ removeOldApp: false })
    const factorId = start.ok ? start.data!.factorId : ""
    expect(await completeSecondFactorEnrollment({ factorId, code: "000000" })).toMatchObject({ ok: false })
    expect(state.attempts).toEqual([false])
    expect(state.failures).toEqual(["WRONG_MFA"])
    state.blocked = true
    expect(await completeSecondFactorEnrollment({ factorId, code: GOOD_CODE })).toEqual({
      ok: false,
      error: "Troppi tentativi",
    })
    expect(state.failures).toEqual(["WRONG_MFA", "BLOCKED"])
    expect(supabase.verified).toEqual([])
    expect(state.notices).toEqual([])
  })
})
