import "server-only"

import { UserRole, type Prisma } from "@prisma/client"

import { logError } from "@/lib/logging/log-error"
import { prisma } from "@/lib/prisma"
import { createAdminClient } from "@/lib/supabase/admin-client"

import { normalizeEmail } from "./access-status-types"
import { findAuthUserByEmail, getAuthUsersByIds } from "./auth-users"
import type { LoginEmailChange } from "./login-email-types"

// ─────────────────────────────────────────────────────────────────────────
// L'email con cui si entra vive in due posti: auth.users (Supabase, quella
// che conta al login) e users (Prisma, quella che usa «Password
// dimenticata»). Per un genitore c'è anche quella della scheda. Cambiarne
// una sola vuol dire un genitore che scrive l'email giusta e si sente dire
// «Email o password non corretti»: si cambiano insieme, da qui.
//
// Ordine: prima Supabase, che può rifiutare, poi il database; se il
// database non salva, in Supabase torna quella di prima.
// ─────────────────────────────────────────────────────────────────────────

/** L'email è già l'accesso di qualcun altro (nel portale o in Supabase)? */
export async function loginEmailTaken(userId: string, email: string): Promise<boolean> {
  const [user, authUser] = await Promise.all([
    prisma.user.findFirst({
      where: { email: { equals: email, mode: "insensitive" }, NOT: { id: userId } },
      select: { id: true },
    }),
    findAuthUserByEmail(email),
  ])
  return user !== null || (authUser !== null && authUser.id !== userId)
}

/** Cambia l'email in Supabase. null = fatto. */
export async function setLoginEmail(
  userId: string,
  email: string,
): Promise<"taken" | "failed" | null> {
  const { error } = await createAdminClient().auth.admin.updateUserById(userId, { email })
  if (!error) return null
  logError("[login email] update failed", { name: "AuthError", code: error.code })
  return error.code === "email_exists" ? "taken" : "failed"
}

export const LOGIN_EMAIL_TAKEN =
  "Questa email è già usata da un altro accesso al portale: scegline un'altra. Non è stato salvato niente."
const LOGIN_EMAIL_FAILED =
  "Non è stato possibile cambiare l'email con cui entra: non è stato salvato niente. Riprova."
const NOT_A_PARENT_ACCOUNT =
  "L'accesso collegato a questa scheda non è di un genitore: l'email non si cambia da qui."

/** L'email con cui entra oggi l'account, o null se in Supabase non c'è. */
export async function currentLoginEmail(
  userId: string,
): Promise<{ email: string; active: boolean } | null> {
  const authUser = (await getAuthUsersByIds([userId])).get(userId)
  const email = normalizeEmail(authUser?.email)
  return authUser && email ? { email, active: authUser.hasPassword } : null
}

/**
 * Cosa comporta dare a un genitore questa email. `change` null = l'accesso
 * non cambia (nessun account in Supabase, o entra già con questa).
 */
export async function planParentLoginEmail(
  userId: string,
  rawEmail: string,
): Promise<{ ok: true; change: LoginEmailChange | null } | { ok: false; error: string }> {
  const to = normalizeEmail(rawEmail)
  const current = await currentLoginEmail(userId)
  if (!to || !current || current.email === to) return { ok: true, change: null }

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } })
  if (user?.role !== UserRole.PARENT) return { ok: false, error: NOT_A_PARENT_ACCOUNT }
  if (await loginEmailTaken(userId, to)) return { ok: false, error: LOGIN_EMAIL_TAKEN }
  return { ok: true, change: { from: current.email, to, active: current.active } }
}

/**
 * Cambia l'accesso e salva, tutto o niente. `save` gira nella stessa
 * transazione che aggiorna l'utente. Ritorna il messaggio d'errore, o null.
 */
export async function applyLoginEmail(
  userId: string,
  change: LoginEmailChange,
  save: (tx: Prisma.TransactionClient) => Promise<unknown>,
): Promise<string | null> {
  const failure = await setLoginEmail(userId, change.to)
  if (failure) return failure === "taken" ? LOGIN_EMAIL_TAKEN : LOGIN_EMAIL_FAILED
  try {
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { email: change.to } })
      await save(tx)
    })
    return null
  } catch (error) {
    if (await setLoginEmail(userId, change.from)) {
      logError("[login email] not restored", error, { userId })
    }
    throw error
  }
}
