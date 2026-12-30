"use server"

import { revalidatePath } from "next/cache"
import { Prisma, UserRole } from "@prisma/client"

import { prisma } from "@/lib/prisma"
import { requireAdmin } from "@/lib/auth/require-admin"
import type { ActionResult } from "@/lib/schemas/common"
import { uuidSchema } from "@/lib/schemas/common"
import {
  athleteCreateSchema,
  athleteUpdateSchema,
  type AthleteCreateValues,
  type AthleteUpdateValues,
} from "@/lib/schemas/athlete"
import { logError } from "@/lib/logging/log-error"
import { GENERIC_ERROR_MESSAGE } from "@/lib/errors"
import { logAudit } from "@/lib/audit/log-audit"
import { changedFields } from "@/lib/audit/changed-fields"

const ATHLETES_PATH = "/admin/athletes"

function cleanEmptyStrings<T extends Record<string, unknown>>(data: T): T {
  const cleaned: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(data)) {
    cleaned[key] = value === "" ? null : value
  }
  return cleaned as T
}

function mapPrismaError(error: unknown): string {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") return "Codice fiscale già esistente"
    if (error.code === "P2025") return "Allieva non trovata"
    if (error.code === "P2003") return "Un dato collegato non esiste più: ricarica la pagina e riprova"
  }
  logError("[athletes action] unexpected error", error)
  return GENERIC_ERROR_MESSAGE
}

export async function createAthlete(
  values: AthleteCreateValues
): Promise<ActionResult<{ id: string }>> {
  const { userId } = await requireAdmin()

  const parsed = athleteCreateSchema.safeParse(values)
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Dati non validi",
    }
  }

  try {
    const cleaned = cleanEmptyStrings(parsed.data)
    const athlete = await prisma.athlete.create({
      data: cleaned,
      select: { id: true },
    })
    await logAudit({
      userId,
      action: "ATHLETE_CREATE",
      entityType: "Athlete",
      entityId: athlete.id,
      changes: { fields: Object.keys(cleaned) },
    })
    revalidatePath(ATHLETES_PATH)
    return { ok: true, data: { id: athlete.id } }
  } catch (error) {
    return { ok: false, error: mapPrismaError(error) }
  }
}

export async function updateAthlete(
  id: string,
  values: AthleteUpdateValues
): Promise<ActionResult> {
  const { userId } = await requireAdmin()

  const idParsed = uuidSchema.safeParse(id)
  if (!idParsed.success) {
    return { ok: false, error: "Identificativo non valido" }
  }

  const parsed = athleteUpdateSchema.safeParse(values)
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Dati non validi",
    }
  }

  try {
    const cleaned = cleanEmptyStrings(parsed.data)
    const before = await prisma.athlete.findUnique({
      where: { id: idParsed.data },
    })
    await prisma.athlete.update({
      where: { id: idParsed.data, deletedAt: null },
      data: cleaned,
    })
    await logAudit({
      userId,
      action: "ATHLETE_UPDATE",
      entityType: "Athlete",
      entityId: idParsed.data,
      changes: { fields: changedFields(before, cleaned) },
    })
    revalidatePath(ATHLETES_PATH)
    revalidatePath(`${ATHLETES_PATH}/${idParsed.data}`)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mapPrismaError(error) }
  }
}

export async function softDeleteAthlete(id: string): Promise<ActionResult> {
  const { userId } = await requireAdmin()

  const idParsed = uuidSchema.safeParse(id)
  if (!idParsed.success) {
    return { ok: false, error: "Identificativo non valido" }
  }

  try {
    const athlete = await prisma.athlete.findUnique({
      where: { id: idParsed.data },
      select: { deletedAt: true, userId: true },
    })

    if (!athlete || athlete.deletedAt !== null) {
      return { ok: false, error: "Allieva non trovata" }
    }

    // Un'allieva maggiorenne può avere un accesso proprio: nel Cestino va
    // disattivato anche quello, come per genitori e insegnanti. Senza,
    // l'account resterebbe attivo su un profilo che non c'è più.
    await prisma.$transaction([
      prisma.athlete.update({
        where: { id: idParsed.data },
        data: { deletedAt: new Date() },
      }),
      ...(athlete.userId
        ? [
            prisma.user.updateMany({
              where: { id: athlete.userId, role: UserRole.ATHLETE },
              data: { isActive: false },
            }),
          ]
        : []),
    ])

    await logAudit({
      userId,
      action: "ATHLETE_SOFT_DELETE",
      entityType: "Athlete",
      entityId: idParsed.data,
      changes: undefined,
    })
    revalidatePath(ATHLETES_PATH)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mapPrismaError(error) }
  }
}
