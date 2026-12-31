import { beforeEach, describe, expect, it, vi } from "vitest"

// Il login registra «riuscito» solo a chi è entrato davvero, ed «Esci»
// chiude solo questo dispositivo.

const state = { role: "PARENT", recorded: [] as boolean[], signOut: [] as unknown[] }

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))
vi.mock("@/lib/auth/admin-logins", () => ({
  adminUserByEmail: async () => null,
  recordAdminFailure: async () => {},
}))
vi.mock("@/lib/auth/account-state", () => ({
  resolveAccountState: async () => ({ state: "ok", role: state.role }),
}))
vi.mock("@/lib/auth/login-attempts", () => ({
  attemptEmail: (email: string) => email,
  attemptsBlockedUntil: async () => null,
  clientIp: async () => "10.0.0.1",
  recordLoginAttempt: async (_key: unknown, success: boolean) => void state.recorded.push(success),
  TOO_MANY_ATTEMPTS_MESSAGE: "",
}))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      signInWithPassword: async () => ({ data: { user: { id: "u" } }, error: null }),
      signOut: async (options: unknown) => void state.signOut.push(options),
    },
  }),
}))

const { login, logout } = await import("./actions")
const values = { email: "a@prova.local", password: "x" }

beforeEach(() => Object.assign(state, { role: "PARENT", recorded: [], signOut: [] }))

describe("login", () => {
  it("genitore: entrato, riuscito", async () => {
    await expect(login(values)).rejects.toThrow("redirect /parent")
    expect(state.recorded).toEqual([true])
  })

  it("admin: la password giusta non azzera il conto dei codici sbagliati", async () => {
    state.role = "ADMIN"
    await expect(login(values)).rejects.toThrow("redirect /verifica-2fa")
    expect(state.recorded).toEqual([])
  })
})

it("«Esci» chiude solo la sessione di questo dispositivo", async () => {
  await expect(logout()).rejects.toThrow("redirect /login")
  expect(state.signOut).toEqual([{ scope: "local" }])
})
