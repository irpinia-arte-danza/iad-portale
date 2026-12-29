"use server"

import { redirect } from "next/navigation"

import { NO_ACCESS_ROUTE } from "@/lib/auth/account-state"
import {
  currentPasswordIsValid,
  PASSWORD_CHANGED_LOGIN_PATH,
  saveOwnPassword,
} from "@/lib/auth/change-own-password"
import { getCurrentAccount, passwordMissing } from "@/lib/auth/current-account"
import { getDashboardPath } from "@/lib/auth/dashboard-path"
import { adminSecondFactor } from "@/lib/auth/mfa"
import { MFA_VERIFY_FOR_PASSWORD_PATH } from "@/lib/auth/mfa-gate"
import { SESSION_EXPIRED_MESSAGE } from "@/lib/auth/password-policy"
import { isRecentOtpSession } from "@/lib/auth/recent-otp"
import {
  setOwnPasswordSchema,
  type SetOwnPasswordValues,
} from "@/lib/schemas/admin-settings"
import type { ActionResult } from "@/lib/schemas/common"
import { createClient } from "@/lib/supabase/server"

const SESSION_EXPIRED = SESSION_EXPIRED_MESSAGE

// La sessione viene da un invito o da un recupero aperti negli ultimi 15
// minuti? Lo dice il claim amr del JWT, letto e verificato da Supabase.
export async function sessionFromRecentLink(): Promise<boolean> {
  const supabase = await createClient()
  const { data, error } = await supabase.auth.getClaims()
  if (error || !data?.claims) return false
  return isRecentOtpSession(data.claims)
}

// Serve la password attuale? No se la sessione viene da un link appena
// aperto, e no se una password non c'è mai stata (invito aperto e poi
// lasciato a metà: password-gate.ts). Stessa regola per pagina e action.
export async function currentPasswordRequired(): Promise<boolean> {
  if (await sessionFromRecentLink()) return false
  return !(await passwordMissing())
}

// Unica action «scegli password» per tutti i ruoli (primo accesso e
// recupero). Senza un link personale appena aperto serve la password
// attuale: una sessione lasciata aperta su un telefono non deve bastare a
// prendersi l'account. Dopo il salvataggio: via le altre sessioni, email di
// avviso all'interessato, dashboard del proprio ruolo. Nessun parametro
// "next" da validare.
export async function setOwnPassword(
  values: SetOwnPasswordValues,
): Promise<ActionResult> {
  const account = await getCurrentAccount()
  if (account.state === "anonymous") {
    return { ok: false, error: SESSION_EXPIRED }
  }
  if (account.state === "blocked") {
    redirect(NO_ACCESS_ROUTE)
  }

  const parsed = setOwnPasswordSchema.safeParse(values)
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Password non valida",
    }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user?.email) return { ok: false, error: SESSION_EXPIRED }

  // Un admin con il secondo fattore attivo cambia la password solo con una
  // sessione aal2 (o il lasciapassare del codice di recupero). La pagina lo
  // ha già chiesto: qui si arriva solo se nel frattempo è scaduto. Un admin
  // appena invitato, senza fattore, deve prima poter scegliere la password:
  // il secondo fattore glielo chiede subito dopo.
  const secondFactor =
    account.role === "ADMIN" ? await adminSecondFactor(supabase, account.userId) : null
  if (secondFactor?.due) redirect(MFA_VERIFY_FOR_PASSWORD_PATH)

  if (await currentPasswordRequired()) {
    const current = parsed.data.currentPassword
    if (!current) {
      return {
        ok: false,
        error:
          "Inserisci la password attuale, oppure richiedi un link da «Password dimenticata».",
      }
    }
    if (!(await currentPasswordIsValid(user.email, current))) {
      return { ok: false, error: "La password attuale non è corretta." }
    }
  }

  const saved = await saveOwnPassword({
    supabase,
    user,
    newPassword: parsed.data.newPassword,
    secondFactor,
  })
  if (!saved.ok) return saved

  redirect(saved.sessionClosed ? PASSWORD_CHANGED_LOGIN_PATH : getDashboardPath(account.role))
}
