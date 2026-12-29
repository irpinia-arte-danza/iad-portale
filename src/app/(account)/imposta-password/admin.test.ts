import { beforeEach, describe, expect, it, vi } from "vitest"

import { FakeSupabaseAuth, GOOD_CODE } from "@/lib/auth/testing/fake-supabase-auth"

// «Password dimenticata» di un admin con l'app collegata: dopo il giro la
// password nuova deve essere quella valida, sia con i sei numeri sia con un
// codice di recupero.

class RedirectError extends Error {
  constructor(public readonly to: string) {
    super(`redirect ${to}`)
  }
}

let supabase = new FakeSupabaseAuth()
const state = { recoveryPass: false, notices: 0 }

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new RedirectError(to)
  },
}))
vi.mock("next/server", () => ({ after: (fn: () => unknown) => void fn() }))
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }))
vi.mock("@/lib/auth/current-account", () => ({
  getCurrentAccount: async () => ({ state: "ok", userId: supabase.userId, role: "ADMIN" }),
  passwordMissing: async () => false,
}))
vi.mock("@/lib/auth/mfa-recovery-pass", async (original) => ({
  ...(await original<object>()),
  recoveryPassKey: () => Buffer.alloc(0),
  verifyRecoveryPass: () => state.recoveryPass,
}))
vi.mock("@/lib/auth/password-changed-email", () => ({
  sendPasswordChangedNotice: async () => void (state.notices += 1),
}))
vi.mock("@/lib/prisma", () => ({
  prisma: {
    auditLog: { create: async () => ({}) },
    user: { findUnique: async () => ({ firstName: "Prova" }) },
    mfaRecoveryCode: { count: async () => 7 },
  },
}))
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => supabase.client() }))
vi.mock("@/lib/supabase/admin-client", () => ({ createAdminClient: () => supabase.admin() }))
vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "finta")

const { setOwnPassword } = await import("./actions")

const NEW = "Nuova-pass-1!"
async function save(): Promise<string> {
  try {
    return JSON.stringify(
      await setOwnPassword({ currentPassword: "", newPassword: NEW, confirmPassword: NEW }),
    )
  } catch (error) {
    if (error instanceof RedirectError) return error.to
    throw error
  }
}

describe("password dimenticata, admin con l'app collegata", () => {
  beforeEach(() => {
    supabase = new FakeSupabaseAuth()
    supabase.addFactor("IAD Portale")
    supabase.open("recovery")
    state.recoveryPass = false
    state.notices = 0
  })

  it("senza secondo fattore: alla verifica, con ritorno alla password; niente salvato", async () => {
    expect(await save()).toBe("/verifica-2fa?dopo=password")
    expect(supabase.password).toBe("Vecchia-pass-1")
  })

  it("dopo i sei numeri: la password nuova è quella valida e si resta dentro", async () => {
    await supabase.client().auth.mfa.challengeAndVerify({ factorId: "f1", code: GOOD_CODE })
    expect(await save()).toBe("/admin/dashboard")
    expect(supabase.password).toBe(NEW)
    expect(supabase.session).not.toBeNull()
    expect(state.notices).toBe(1)
  })

  it("dopo un codice di recupero: salvata con la service role, poi si rientra dal login", async () => {
    state.recoveryPass = true
    expect(await save()).toBe("/login?avviso=password-cambiata")
    expect(supabase.password).toBe(NEW)
    // Supabase ha chiuso tutte le sessioni, anche questa
    expect(supabase.session).toBeNull()
    expect(supabase.appMetadata).toMatchObject({ password_set: true })
    expect(state.notices).toBe(1)
  })
})
