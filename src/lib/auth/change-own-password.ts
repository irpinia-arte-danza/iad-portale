import "server-only"

import { after } from "next/server"

import { createServerClient } from "@supabase/ssr"
import type { SupabaseClient, User } from "@supabase/supabase-js"

import { logError } from "@/lib/logging/log-error"
import { prisma } from "@/lib/prisma"
import { createAdminClient } from "@/lib/supabase/admin-client"

import type { AdminSecondFactor } from "./mfa"
import { sendPasswordChangedNotice } from "./password-changed-email"
import { PASSWORD_SET_KEY } from "./password-gate"
import { passwordErrorMessage } from "./password-policy"

// ─────────────────────────────────────────────────────────────────────────
// Il cambio della propria password, uno solo per /imposta-password e per
// Impostazioni › Account. Chi chiama ha già controllato sessione, secondo
// fattore e, quando serve, la password attuale.
//
// Con un secondo fattore collegato Supabase accetta la password nuova solo
// da una sessione aal2 (insufficient_aal). Il codice di recupero è nostro e
// non alza l'aal: in quel caso si salva con la service role. Supabase allora
// chiude TUTTE le sessioni, compresa questa (UpdatePassword senza sessione
// → Logout): `sessionClosed` dice a chi chiama di rimandare al login.
// ─────────────────────────────────────────────────────────────────────────

export const PASSWORD_CHANGED_LOGIN_PATH = "/login?avviso=password-cambiata"

// La password attuale si verifica con un client senza cookie: se è giusta
// Supabase apre una sessione che non viene salvata da nessuna parte (e che
// il salvataggio chiude), se è sbagliata risponde con l'errore delle
// credenziali.
export async function currentPasswordIsValid(
  email: string,
  password: string,
): Promise<boolean> {
  const probe = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { getAll: () => [], setAll: () => {} } },
  )
  const { error } = await probe.auth.signInWithPassword({ email, password })
  return !error
}

export type SaveOwnPasswordResult =
  | { ok: true; sessionClosed: boolean }
  | { ok: false; error: string }

export async function saveOwnPassword(input: {
  supabase: Pick<SupabaseClient, "auth">
  user: User
  newPassword: string
  // Solo per gli admin: null per gli altri ruoli
  secondFactor: AdminSecondFactor | null
}): Promise<SaveOwnPasswordResult> {
  const { supabase, user, newPassword, secondFactor } = input
  const admin = createAdminClient()
  // Il flag che apre le aree (password-gate.ts). In app_metadata, che solo
  // la service role scrive: l'utente non può metterselo da solo. Si unisce
  // a quello che c'è già (provider, providers).
  const appMetadata = { ...user.app_metadata, [PASSWORD_SET_KEY]: true }

  const withServiceRole =
    secondFactor !== null &&
    secondFactor.factor !== null &&
    secondFactor.aal !== "aal2" &&
    secondFactor.recoveryPass

  if (withServiceRole) {
    const { error } = await admin.auth.admin.updateUserById(user.id, {
      password: newPassword,
      app_metadata: appMetadata,
    })
    if (error) {
      logError("[password] updateUserById failed", { name: "AuthError", code: error.code })
      return { ok: false, error: passwordErrorMessage(error) }
    }
    // La sessione su Supabase non c'è più: via anche i cookie
    await supabase.auth.signOut({ scope: "local" })
  } else {
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    if (error) {
      logError("[password] updateUser failed", { name: "AuthError", code: error.code })
      return { ok: false, error: passwordErrorMessage(error) }
    }
    // Se fallisce la password resta salvata, ma il proxy rimanderebbe a
    // /imposta-password: meglio dirlo subito.
    const { error: flagError } = await admin.auth.admin.updateUserById(user.id, {
      app_metadata: appMetadata,
    })
    if (flagError) {
      logError("[password] password_set flag failed", { name: "AuthError", code: flagError.code })
      return {
        ok: false,
        error:
          "Password salvata, ma non è stato possibile completare l'accesso: riprova.",
      }
    }
    // Le altre sessioni (altro telefono, altro browser) cadono: resta solo
    // questa, che ha appena dimostrato di conoscere la password
    const { error: signOutError } = await supabase.auth.signOut({ scope: "others" })
    if (signOutError) {
      logError("[password] signOut others failed", { name: "AuthError", code: signOutError.code })
    }
  }

  const changedAt = new Date()
  await prisma.auditLog.create({
    data: {
      userId: user.id,
      action: "CHANGE_PASSWORD",
      entityType: "User",
      entityId: user.id,
    },
  })

  const email = user.email
  if (email) {
    after(async () => {
      try {
        const profile = await prisma.user.findUnique({
          where: { id: user.id },
          select: { firstName: true },
        })
        await sendPasswordChangedNotice({
          userId: user.id,
          email,
          firstName: profile?.firstName ?? null,
          changedAt,
        })
      } catch (error) {
        logError("[password] notice email failed", error)
      }
    })
  }

  return { ok: true, sessionClosed: withServiceRole }
}
