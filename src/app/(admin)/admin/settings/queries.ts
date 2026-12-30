import { cache } from "react"

import { cardManagersData, type CardManagerRow } from "@/lib/cards/card-managers"
import { prisma } from "@/lib/prisma"
import { getAuthUsersByIds } from "@/lib/auth/auth-users"
import { requireAdmin } from "@/lib/auth/require-admin"

export const getBrandSettings = cache(async () => {
  await requireAdmin()

  const settings = await prisma.brandSettings.findUnique({ where: { id: 1 } })
  if (!settings) {
    throw new Error("BrandSettings non trovato (seed non eseguito?)")
  }
  return settings
})

export const getReceiptSettings = cache(async () => {
  await requireAdmin()

  const settings = await prisma.receiptSettings.findUnique({ where: { id: 1 } })
  if (!settings) {
    throw new Error("ReceiptSettings non trovato (seed non eseguito?)")
  }
  return settings
})

export const getUserProfile = cache(async (userId: string) => {
  await requireAdmin()

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      phone: true,
      role: true,
    },
  })
  if (!user) throw new Error("Utente non trovato")
  return user
})

export const getAdminUsers = cache(async () => {
  await requireAdmin()

  const users = await prisma.user.findMany({
    where: { role: "ADMIN", deletedAt: null },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      isActive: true,
      createdAt: true,
    },
    orderBy: { createdAt: "asc" },
  })
  // Invitato: link mandato, password non ancora scelta
  const auth = await getAuthUsersByIds(users.map((u) => u.id))
  return users.map((u) => ({ ...u, invited: !auth.get(u.id)?.hasPassword }))
})

export type AuditLogRow = {
  id: string
  action: string
  entityType: string
  entityId: string | null
  createdAt: Date
  userEmail: string | null
  userName: string | null
  changes: unknown
}

export async function getSettingsAuditLog(
  limit = 50,
): Promise<AuditLogRow[]> {
  await requireAdmin()

  const rows = await prisma.auditLog.findMany({
    where: {
      entityType: { in: ["BrandSettings", "ReceiptSettings", "User"] },
      action: {
        in: [
          "UPDATE_BRAND",
          "UPDATE_ASSOCIATION",
          "UPDATE_RICEVUTE",
          "UPDATE_PROFILE",
          "CHANGE_PASSWORD",
          "INVITE_ADMIN",
          "LOGO_UPLOAD",
          "LOGO_DELETE",
          "MFA_ENROLL",
          "MFA_RESET",
          "INVITE_CARD_MANAGER",
          "REVOKE_CARD_MANAGER",
        ],
      },
    },
    orderBy: { createdAt: "desc" },
    take: limit,
    include: {
      user: {
        select: { email: true, firstName: true, lastName: true },
      },
    },
  })

  return rows.map((r) => ({
    id: r.id,
    action: r.action,
    entityType: r.entityType,
    entityId: r.entityId,
    createdAt: r.createdAt,
    userEmail: r.user?.email ?? null,
    userName: r.user
      ? [r.user.firstName, r.user.lastName].filter(Boolean).join(" ") || null
      : null,
    changes: r.changes,
  }))
}

// Referenti tessere attivi, per la sezione in Impostazioni › Admin
export async function getCardManagers(): Promise<CardManagerRow[]> {
  await requireAdmin()
  return cardManagersData()
}
