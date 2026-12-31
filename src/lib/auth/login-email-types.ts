// Tipi condivisi fra server e modulo. Nessun import server-only qui.

// Nell'audit: è cambiata anche l'email con cui entra
export const LOGIN_EMAIL_FIELD = "loginEmail"

export type LoginEmailChange = {
  from: string
  to: string
  // false = invitato che non ha ancora scelto la password
  active: boolean
}

// Il salvataggio si è fermato: serve un sì, perché cambia l'email con cui
// la persona entra
export type LoginEmailConfirmation = {
  ok: false
  error: string
  loginEmail: LoginEmailChange
}

export function loginEmailConfirmation(change: LoginEmailChange): LoginEmailConfirmation {
  return {
    ok: false,
    error: `Da ora entrerebbe con ${change.to}: conferma il cambio.`,
    loginEmail: change,
  }
}
