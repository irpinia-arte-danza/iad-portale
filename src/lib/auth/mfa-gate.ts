import { UserRole } from "@prisma/client"

import { getDashboardPath } from "./dashboard-path"
import { SET_PASSWORD_PATH } from "./password-gate"

// ─────────────────────────────────────────────────────────────────────────
// Il secondo fattore degli admin: dove si decide.
//
// Supabase Auth scrive nel JWT il livello della sessione: `aal1` dopo la
// password, `aal2` dopo il codice TOTP. Per il ruolo ADMIN una sessione
// aal1 non è un admin: è qualcuno che ha superato il primo passaggio e deve
// fare il secondo. Questa è l'unica funzione che lo decide; la usano
// requireAdmin() (pagine, query, action) e il proxy (prima che una pagina
// parta). Genitori, insegnanti e allieve non hanno il secondo fattore in
// questa versione: per loro aal1 basta, come oggi.
//
// Il codice di recupero non passa da Supabase (che non lo prevede): dopo
// averlo usato il portale rilascia un «lasciapassare» firmato, legato alla
// sessione (mfa-recovery-pass.ts), che qui vale come aal2.
// ─────────────────────────────────────────────────────────────────────────

export type AuthenticatorLevel = "aal1" | "aal2"

export type SessionLevel = {
  aal: AuthenticatorLevel
  // Il claim session_id del JWT: identifica la sessione, cambia a ogni login
  sessionId: string | null
}

export const MFA_VERIFY_PATH = "/verifica-2fa"
export const MFA_ENROLL_PATH = "/imposta-2fa"

// «Password dimenticata» di un admin: il secondo fattore si chiede prima del
// modulo, poi si torna lì. Il ritorno è un'etichetta, mai un indirizzo.
export const AFTER_PASSWORD = "password"
export const MFA_VERIFY_FOR_PASSWORD_PATH = `${MFA_VERIFY_PATH}?dopo=${AFTER_PASSWORD}`

export function afterSecondFactorPath(after: unknown): string {
  return after === AFTER_PASSWORD
    ? `${SET_PASSWORD_PATH}?tipo=recupero`
    : getDashboardPath(UserRole.ADMIN)
}

/**
 * Questa sessione deve ancora dimostrare il secondo fattore? Sì se non l'ha
 * superato e l'admin ha un'app collegata, oppure ha ancora codici di
 * recupero. Il secondo caso è chi, entrato con un codice, ha tolto l'app
 * vecchia e non ha finito di collegare la nuova: senza questa regola a
 * chiunque avesse la password basterebbe collegare il proprio telefono. Un
 * admin nuovo o azzerato dal collega non ha né app né codici, e si iscrive.
 */
export function secondFactorDue(input: {
  passed: boolean
  hasFactor: boolean
  recoveryCodesLeft: number
}): boolean {
  return !input.passed && (input.hasFactor || input.recoveryCodesLeft > 0)
}

// Dal JWT (getClaims) al livello: tutto ciò che non è esplicitamente aal2
// è aal1
export function sessionLevelFromClaims(claims: unknown): SessionLevel {
  if (!claims || typeof claims !== "object") return { aal: "aal1", sessionId: null }
  const c = claims as { aal?: unknown; session_id?: unknown }
  return {
    aal: c.aal === "aal2" ? "aal2" : "aal1",
    sessionId: typeof c.session_id === "string" ? c.session_id : null,
  }
}

export type AdminGateInput = {
  role: UserRole
  aal: AuthenticatorLevel
  // Un codice di recupero usato in questa sessione (lasciapassare valido)
  recoveryPass: boolean
}

export type AdminGateResult = "ok" | "second-factor"

export function adminGate(input: AdminGateInput): AdminGateResult {
  if (input.role !== UserRole.ADMIN) return "ok"
  return input.aal === "aal2" || input.recoveryPass ? "ok" : "second-factor"
}
