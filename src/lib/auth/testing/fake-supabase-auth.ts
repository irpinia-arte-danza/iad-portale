// ─────────────────────────────────────────────────────────────────────────
// Supabase Auth finto, SOLO per i test. Un utente, i suoi fattori, la sua
// sessione, con le regole vere lette nel sorgente pubblico (supabase/auth,
// internal/api/mfa.go, user.go, admin.go) che hanno fatto nascere i bachi:
//  - due fattori con lo stesso nome: mfa_factor_name_conflict;
//  - con un fattore verificato, collegarne un altro o toglierlo vuole aal2;
//  - con un fattore verificato, cambiare password o email vuole aal2;
//  - la password cambiata con la service role chiude TUTTE le sessioni;
//  - togliere il fattore con cui si è entrati riporta la sessione ad aal1.
// ─────────────────────────────────────────────────────────────────────────

export type FakeFactor = {
  id: string
  status: "verified" | "unverified"
  friendly_name: string
  factor_type: "totp"
  created_at: string
}

type Failure = { code: string; message: string; status: number; name: string }

const fail = (code: string, status = 422, message = code): { data: null; error: Failure } => ({
  data: null,
  error: { code, status, message, name: "AuthApiError" },
})

export const GOOD_CODE = "123456"

export class FakeSupabaseAuth {
  userId = "00000000-0000-4000-8000-0000000000ad"
  email = "admin@prova.local"
  password = "Vecchia-pass-1"
  appMetadata: Record<string, unknown> = { password_set: true }
  factors: FakeFactor[] = []
  // null = nessuna sessione (uscito, o chiusa da Supabase)
  session: null | {
    id: string
    aal: "aal1" | "aal2"
    factorId: string | null
    amr: { method: string; timestamp: number }[]
  } = null
  // Email già usate da altri account
  otherEmails = new Set<string>()
  private counter = 0

  open(method: "password" | "recovery" | "invite", id = "s1") {
    const timestamp = Math.floor(Date.now() / 1000)
    this.session = { id, aal: "aal1", factorId: null, amr: [{ method, timestamp }] }
  }

  addFactor(name: string, status: FakeFactor["status"] = "verified"): FakeFactor {
    const n = ++this.counter
    const factor: FakeFactor = {
      id: `f${n}`,
      status,
      friendly_name: name,
      factor_type: "totp",
      created_at: new Date(Date.UTC(2026, 0, 1, 0, 0, n)).toISOString(),
    }
    this.factors.push(factor)
    return factor
  }

  get verified(): FakeFactor[] {
    return this.factors.filter((f) => f.status === "verified")
  }

  private get lowAal(): boolean {
    return this.verified.length > 0 && this.session?.aal !== "aal2"
  }

  private remove(id: string) {
    this.factors = this.factors.filter((f) => f.id !== id)
    if (this.session?.factorId === id) {
      this.session = { ...this.session, aal: "aal1", factorId: null }
    }
  }

  private token(): string {
    const part = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url")
    const s = this.session
    return `${part({ alg: "none" })}.${part({ aal: s?.aal, session_id: s?.id, amr: s?.amr })}.x`
  }

  private user() {
    return {
      id: this.userId,
      email: this.email,
      app_metadata: this.appMetadata,
      user_metadata: {},
      aud: "authenticated",
      created_at: "2026-01-01T00:00:00Z",
    }
  }

  // Il client con i cookie di chi naviga
  client() {
    const missing = fail("session_not_found", 403)
    return {
      auth: {
        getUser: async () =>
          this.session
            ? { data: { user: this.user() }, error: null }
            : { data: { user: null }, error: missing.error },
        getSession: async () => ({
          data: { session: this.session ? { access_token: this.token() } : null },
        }),
        getClaims: async () =>
          this.session
            ? { data: { claims: { amr: this.session.amr } }, error: null }
            : { data: null, error: missing.error },
        updateUser: async ({ password }: { password: string }) => {
          if (!this.session) return missing
          if (this.lowAal) return fail("insufficient_aal", 401)
          if (password === this.password) return fail("same_password")
          this.password = password
          return { data: { user: this.user() }, error: null }
        },
        signOut: async ({ scope }: { scope?: string } = {}) => {
          if (scope !== "others") this.session = null
          return { error: null }
        },
        mfa: {
          listFactors: async () => ({
            data: { all: [...this.factors], totp: this.verified },
            error: null,
          }),
          unenroll: async ({ factorId }: { factorId: string }) => {
            const factor = this.factors.find((f) => f.id === factorId)
            if (!factor) return fail("mfa_factor_not_found", 404)
            if (factor.status === "verified" && this.session?.aal !== "aal2") {
              return fail("insufficient_aal")
            }
            this.remove(factorId)
            return { data: { id: factorId }, error: null }
          },
          enroll: async ({ friendlyName }: { friendlyName: string }) => {
            if (this.factors.some((f) => f.friendly_name === friendlyName)) {
              return fail("mfa_factor_name_conflict")
            }
            if (this.lowAal) return fail("insufficient_aal", 403)
            const factor = this.addFactor(friendlyName, "unverified")
            return {
              data: {
                id: factor.id,
                totp: {
                  qr_code: "data:image/svg+xml;utf-8,<svg/>",
                  secret: "JBSWY3DPEHPK3PXP",
                  uri: "otpauth://",
                },
              },
              error: null,
            }
          },
          challengeAndVerify: async ({ factorId, code }: { factorId: string; code: string }) => {
            const factor = this.factors.find((f) => f.id === factorId)
            if (!factor || !this.session) return fail("mfa_factor_not_found", 404)
            if (code !== GOOD_CODE) {
              return fail("mfa_verification_failed", 422, "Invalid TOTP code entered")
            }
            factor.status = "verified"
            this.factors = this.verified
            this.session = { ...this.session, aal: "aal2", factorId }
            return { data: {}, error: null }
          },
        },
      },
    }
  }

  // Il client con la service role
  admin() {
    return {
      auth: {
        admin: {
          updateUserById: async (
            _id: string,
            attrs: { password?: string; email?: string; app_metadata?: Record<string, unknown> },
          ) => {
            // Nessun email_exists: l'API admin si scontra con l'indice unico
            // e risponde con un errore generico
            if (attrs.email && this.otherEmails.has(attrs.email)) {
              return fail("unexpected_failure", 500, "Error updating user")
            }
            if (attrs.email) this.email = attrs.email
            if (attrs.app_metadata) this.appMetadata = attrs.app_metadata
            if (attrs.password) {
              this.password = attrs.password
              this.session = null
            }
            return { data: { user: this.user() }, error: null }
          },
          mfa: {
            listFactors: async () => ({ data: { factors: [...this.factors] }, error: null }),
            deleteFactor: async ({ id }: { id: string }) => {
              this.remove(id)
              return { data: { id }, error: null }
            },
          },
        },
      },
    }
  }
}
