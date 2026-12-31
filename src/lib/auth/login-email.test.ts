import { beforeEach, describe, expect, it, vi } from "vitest"

import { EMAIL_WITH_ACCESS } from "@/lib/schemas/email-with-access"

import type { AccessProfileKind } from "./access-status-types"

// Stessa regola per genitori, insegnanti e allieve maggiorenni: scheda,
// utente e Supabase cambiano insieme, dopo un sì.

const account = { email: "", userEmail: "", role: "", taken: false, failSave: false }

vi.mock("server-only", () => ({}))
vi.mock("@/lib/logging/log-error", () => ({ logError: () => {} }))
vi.mock("./auth-users", () => ({
  getAuthUsersByIds: async () =>
    new Map([["u-1", { id: "u-1", email: account.email, hasPassword: true }]]),
  findAuthUserByEmail: async () => (account.taken ? { id: "altro" } : null),
}))
vi.mock("@/lib/supabase/admin-client", () => ({
  createAdminClient: () => ({
    auth: {
      admin: {
        updateUserById: async (_id: string, { email }: { email: string }) => {
          account.email = email
          return { error: null }
        },
      },
    },
  }),
}))
vi.mock("@/lib/prisma", () => {
  const prisma = {
    user: {
      findFirst: async () => null,
      findUnique: async () => ({ role: account.role }),
      update: async ({ data }: { data: { email: string } }) => {
        if (account.failSave) throw new Error("database giù")
        account.userEmail = data.email
      },
    },
    $transaction: async (run: (tx: unknown) => Promise<unknown>) => run(prisma),
  }
  return { prisma }
})

const { alignLoginEmail, saveWithLoginEmail } = await import("./login-email")

const OLD = "vecchia@example.it"
const NEW = "nuova@example.it"

describe.each<AccessProfileKind>(["PARENT", "TEACHER", "ATHLETE"])("%s", (kind) => {
  const save = vi.fn(async () => {})
  const change = (over: Partial<Parameters<typeof saveWithLoginEmail>[0]> = {}) =>
    saveWithLoginEmail({
      kind,
      accountId: "u-1",
      before: OLD,
      after: NEW,
      confirmed: true,
      save,
      ...over,
    })

  beforeEach(() => {
    save.mockClear()
    Object.assign(account, { email: OLD, userEmail: OLD, role: kind, taken: false, failSave: false })
  })

  it("senza conferma non salva, e dice con cosa entrerebbe", async () => {
    expect(await change({ confirmed: false })).toMatchObject({
      ok: false,
      loginEmail: { from: OLD, to: NEW, active: true },
    })
    expect([save.mock.calls.length, account.email]).toEqual([0, OLD])
  })

  it("con la conferma entra con la nuova", async () => {
    expect(await change()).toEqual({ ok: true, loginChanged: true })
    expect(save).toHaveBeenCalledOnce()
    expect(account).toMatchObject({ email: NEW, userEmail: NEW })
  })

  it("già di un altro accesso, o account di un altro ruolo: niente cambia", async () => {
    account.taken = true
    expect(await change()).toMatchObject({ ok: false, error: expect.stringContaining("già usata") })
    Object.assign(account, { taken: false, role: "ADMIN" })
    expect(await change()).toMatchObject({ ok: false })
    expect([save.mock.calls.length, account.email]).toEqual([0, OLD])
  })

  it("il database non salva: l'accesso torna quello di prima", async () => {
    account.failSave = true
    await expect(change()).rejects.toThrow("database giù")
    expect(account.email).toBe(OLD)
  })

  it("l'email non si toglie a chi ha un accesso, si toglie a chi non ce l'ha", async () => {
    expect(await change({ after: "" })).toEqual({ ok: false, error: EMAIL_WITH_ACCESS[kind] })
    expect(await change({ after: "", accountId: null })).toEqual({ ok: true, loginChanged: false })
    expect(save).toHaveBeenCalledOnce()
  })

  it("email non toccata: si salva senza domande", async () => {
    expect(await change({ after: undefined, confirmed: false })).toMatchObject({ ok: true })
    expect(await change({ after: OLD, confirmed: false })).toMatchObject({ ok: true })
    expect(account.email).toBe(OLD)
  })

  it("già diverse: il tasto le rimette uguali", async () => {
    expect(await alignLoginEmail(kind, "u-1", NEW)).toEqual({ ok: true, loginChanged: true })
    expect(account.email).toBe(NEW)
  })
})
