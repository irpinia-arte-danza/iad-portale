import { beforeEach, describe, expect, it, vi } from "vitest"

import { FakeSupabaseAuth } from "@/lib/auth/testing/fake-supabase-auth"

// Impostazioni › Account: email di accesso (prima Supabase, poi il database)
// e cambio password (con quella attuale, e l'avviso).

class RedirectError extends Error {
  constructor(public readonly to: string) {
    super(`redirect ${to}`)
  }
}

let supabase = new FakeSupabaseAuth()
const db = { email: "admin@prova.local", taken: false, failUpdate: false }
const state = { notices: 0, recoveryPass: false }

vi.mock("next/cache", () => ({ revalidatePath: () => {} }))
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new RedirectError(to)
  },
}))
vi.mock("next/server", () => ({ after: (fn: () => unknown) => void fn() }))
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }))
vi.mock("@/lib/auth/require-admin", () => ({ requireAdmin: async () => ({ userId: supabase.userId }) }))
vi.mock("@/lib/auth/mfa-recovery-pass", async (original) => ({
  ...(await original<object>()),
  recoveryPassKey: () => Buffer.alloc(0),
  verifyRecoveryPass: () => state.recoveryPass,
}))
vi.mock("@/lib/auth/password-changed-email", () => ({
  sendPasswordChangedNotice: async () => void (state.notices += 1),
}))
vi.mock("@/lib/auth/auth-users", () => ({
  findAuthUserByEmail: async (email: string) =>
    supabase.otherEmails.has(email) ? { id: "altro" } : null,
}))
vi.mock("./audit-helpers", () => ({ diffChanges: () => ({}), logSettingsChange: async () => {} }))
vi.mock("@/lib/prisma", () => ({
  prisma: {
    auditLog: { create: async () => ({}) },
    mfaRecoveryCode: { count: async () => 7 },
    user: {
      findUniqueOrThrow: async () => ({ email: db.email }),
      findUnique: async () => ({ firstName: "Prova" }),
      findFirst: async () => (db.taken ? { id: "altro" } : null),
      update: async ({ data }: { data: { email: string } }) => {
        if (db.failUpdate) throw new Error("database giù")
        db.email = data.email
      },
    },
  },
}))
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => supabase.client() }))
vi.mock("@/lib/supabase/admin-client", () => ({ createAdminClient: () => supabase.admin() }))
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: {
      signInWithPassword: async ({ password }: { password: string }) => ({
        error: password === supabase.password ? null : { code: "invalid_credentials" },
      }),
    },
  }),
}))
vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "finta")
vi.stubEnv("RESEND_API_KEY", "finta")

const { changePassword, updateProfile } = await import("./actions")

const profile = (email: string) => ({
  firstName: "Prova",
  lastName: "Admin",
  email,
  phone: "",
  themePreference: "dark" as const,
  localePreference: "it" as const,
})

beforeEach(() => {
  supabase = new FakeSupabaseAuth()
  const factor = supabase.addFactor("IAD Portale")
  supabase.open("password")
  supabase.session = { ...supabase.session!, aal: "aal2", factorId: factor.id }
  Object.assign(db, { email: "admin@prova.local", taken: false, failUpdate: false })
  Object.assign(state, { notices: 0, recoveryPass: false })
})

describe("email di accesso dell'admin", () => {
  it("libera: cambia in Supabase e nel database, in minuscolo", async () => {
    expect(await updateProfile(profile("Nuova@Prova.local"))).toEqual({ ok: true })
    expect([supabase.email, db.email]).toEqual(["nuova@prova.local", "nuova@prova.local"])
  })

  it.each(["database", "Supabase"])("già usata (%s): messaggio, niente cambia", async (where) => {
    if (where === "database") db.taken = true
    else supabase.otherEmails.add("nuova@prova.local")
    const result = await updateProfile(profile("nuova@prova.local"))
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining("già usata") })
    expect([supabase.email, db.email]).toEqual(["admin@prova.local", "admin@prova.local"])
  })

  it("Supabase rifiuta: il database non si tocca", async () => {
    vi.spyOn(supabase, "admin").mockReturnValue({
      auth: { admin: { updateUserById: async () => ({ error: { code: "unexpected_failure" } }) } },
    } as never)
    expect(await updateProfile(profile("nuova@prova.local"))).toMatchObject({ ok: false })
    expect(db.email).toBe("admin@prova.local")
  })

  it("il database non salva: in Supabase torna l'email di prima", async () => {
    db.failUpdate = true
    expect(await updateProfile(profile("nuova@prova.local"))).toMatchObject({ ok: false })
    expect(supabase.email).toBe("admin@prova.local")
  })
})

describe("cambio password da Impostazioni", () => {
  const NEW = "Nuova-pass-1!"
  const values = (currentPassword: string) => ({
    currentPassword,
    newPassword: NEW,
    confirmPassword: NEW,
  })

  it("password attuale mancante o sbagliata: niente cambia, nessun avviso", async () => {
    expect(await changePassword(values(""))).toMatchObject({ ok: false, error: "Scrivi la password attuale" })
    expect(await changePassword(values("sbagliata"))).toMatchObject({ ok: false })
    expect(supabase.password).toBe("Vecchia-pass-1")
    expect(state.notices).toBe(0)
  })

  it("giusta: cambia, parte l'avviso, si resta dentro", async () => {
    expect(await changePassword(values("Vecchia-pass-1"))).toEqual({ ok: true })
    expect(supabase.password).toBe(NEW)
    expect(state.notices).toBe(1)
    expect(supabase.session).not.toBeNull()
  })

  it("entrati con un codice di recupero: cambia e si rientra dal login", async () => {
    supabase.open("password")
    state.recoveryPass = true
    await expect(changePassword(values("Vecchia-pass-1"))).rejects.toMatchObject({
      to: "/login?avviso=password-cambiata",
    })
    expect(supabase.password).toBe(NEW)
  })
})
