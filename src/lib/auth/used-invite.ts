import "server-only"

import { createHash } from "node:crypto"

import type { AuditAction } from "@prisma/client"

import { prisma } from "@/lib/prisma"

import { getAuthUsersByIds } from "./auth-users"

// ─────────────────────────────────────────────────────────────────────────
// «Questo invito l'hai già usato»: come si capisce.
//
// Quando il token viene consumato Supabase lo cancella, e l'errore è lo
// stesso di un link scaduto o sostituito: da solo non dice più di chi era.
// Perciò l'audit dell'invito conserva l'impronta del token (SHA-256 di un
// valore casuale: non si torna indietro, e non apre niente) insieme
// all'account. Riaprendo il link si ritrova l'account e si guarda se da
// quell'invito in poi è entrato e ha una password: allora la risposta giusta
// è il login, non «link non valido».
//
// Il confronto con la data dell'invito serve per chi una password l'aveva
// già (referente revocato e invitato di nuovo): il suo link nuovo è buono.
// ─────────────────────────────────────────────────────────────────────────

export const ALREADY_ACTIVE_LOGIN_PATH = "/login?avviso=accesso-gia-attivo"

const INVITE_ACTIONS: AuditAction[] = [
  "INVITE_PARENT",
  "INVITE_TEACHER",
  "INVITE_ATHLETE",
  "INVITE_ADMIN",
  "INVITE_CARD_MANAGER",
]

export function inviteDigest(tokenHash: string): string {
  return createHash("sha256").update(tokenHash).digest("hex")
}

/** Cosa scrivere nell'audit dell'invito perché si possa ritrovare. */
export function inviteTrace(tokenHash: string, authUserId: string) {
  return { linkDigest: inviteDigest(tokenHash), authUserId }
}

export async function inviteAlreadyUsed(tokenHash: string): Promise<boolean> {
  const invite = await prisma.auditLog.findFirst({
    where: {
      action: { in: INVITE_ACTIONS },
      changes: { path: ["linkDigest"], equals: inviteDigest(tokenHash) },
    },
    select: { changes: true, createdAt: true },
  })
  const authUserId = (invite?.changes as { authUserId?: unknown } | null | undefined)?.authUserId
  if (!invite || typeof authUserId !== "string") return false

  const authUser = (await getAuthUsersByIds([authUserId])).get(authUserId)
  return (
    authUser !== undefined &&
    authUser.hasPassword &&
    authUser.lastSignInAt !== null &&
    authUser.lastSignInAt >= invite.createdAt
  )
}
