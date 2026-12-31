"use server"

import { revalidatePath } from "next/cache"

import { Prisma } from "@prisma/client"

import { prisma } from "@/lib/prisma"
import { nameSearchWhere } from "@/lib/search/person-search"
import { requireAdmin } from "@/lib/auth/require-admin"
import { changedFields } from "@/lib/audit/changed-fields"
import type { ActionResult } from "@/lib/schemas/common"
import { uuidSchema } from "@/lib/schemas/common"
import {
  guardianRelationSchema,
  newGuardianParentSchema,
  type GuardianRelationValues,
  type NewGuardianParentValues,
} from "@/lib/schemas/guardian"
import { duplicatesFound, type DuplicatesFound } from "@/lib/people/duplicates"
import { findParentDuplicates } from "@/lib/people/find-duplicates"
import { logError } from "@/lib/logging/log-error"
import { FISCAL_CODE_TAKEN, GENERIC_ERROR_MESSAGE } from "@/lib/errors"
import { logAudit } from "@/lib/audit/log-audit"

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
    if (error.code === "P2002") {
      const target = (error.meta?.target as string[] | undefined) ?? []
      if (target.includes("fiscal_code")) {
        return FISCAL_CODE_TAKEN
      }
      return "Questo genitore è già collegato a questa allieva"
    }
    if (error.code === "P2025") return "Questo dato non esiste più: ricarica la pagina"
    if (error.code === "P2003") return "Un dato collegato non esiste più: ricarica la pagina e riprova"
  }
  logError("[guardians action] unexpected error", error)
  return GENERIC_ERROR_MESSAGE
}

async function clearPrimaryFlagsBeforeWrite(
  tx: Prisma.TransactionClient,
  athleteId: string,
  excludeId: string | null,
  flags: { isPrimaryContact: boolean; isPrimaryPayer: boolean }
) {
  const updates: Promise<unknown>[] = []
  if (flags.isPrimaryContact) {
    updates.push(
      tx.athleteParent.updateMany({
        where: {
          athleteId,
          ...(excludeId ? { NOT: { id: excludeId } } : {}),
        },
        data: { isPrimaryContact: false },
      })
    )
  }
  if (flags.isPrimaryPayer) {
    updates.push(
      tx.athleteParent.updateMany({
        where: {
          athleteId,
          ...(excludeId ? { NOT: { id: excludeId } } : {}),
        },
        data: { isPrimaryPayer: false },
      })
    )
  }
  if (updates.length > 0) await Promise.all(updates)
}

export async function linkExistingGuardian(
  athleteId: string,
  parentId: string,
  relationData: GuardianRelationValues
): Promise<ActionResult> {
  const { userId } = await requireAdmin()

  const athleteIdParsed = uuidSchema.safeParse(athleteId)
  const parentIdParsed = uuidSchema.safeParse(parentId)
  if (!athleteIdParsed.success || !parentIdParsed.success) {
    return { ok: false, error: "Identificativo non valido" }
  }

  const parsed = guardianRelationSchema.safeParse(relationData)
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Dati non validi",
    }
  }

  try {
    const pivot = await prisma.$transaction(async (tx) => {
      await clearPrimaryFlagsBeforeWrite(
        tx,
        athleteIdParsed.data,
        null,
        parsed.data
      )
      const pivot = await tx.athleteParent.create({
        data: {
          athleteId: athleteIdParsed.data,
          parentId: parentIdParsed.data,
          ...parsed.data,
        },
        select: { id: true },
      })
      return pivot
    })
    await logAudit({
      userId,
      action: "GUARDIAN_LINK",
      entityType: "AthleteParent",
      entityId: pivot.id,
      changes: { athleteId: athleteIdParsed.data, parentId: parentIdParsed.data, relationship: parsed.data.relationship },
    })
    revalidatePath(`${ATHLETES_PATH}/${athleteIdParsed.data}`)
    revalidatePath(`/admin/parents/${parentIdParsed.data}`)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mapPrismaError(error) }
  }
}

export async function linkNewGuardian(
  athleteId: string,
  parentData: NewGuardianParentValues,
  relationData: GuardianRelationValues,
  // Schede simili già viste: «Crea lo stesso»
  acceptedDuplicates: string[] = []
): Promise<ActionResult<{ parentId: string }> | DuplicatesFound> {
  const { userId } = await requireAdmin()

  const athleteIdParsed = uuidSchema.safeParse(athleteId)
  if (!athleteIdParsed.success) {
    return { ok: false, error: "Identificativo non valido" }
  }

  const parentParsed = newGuardianParentSchema.safeParse(parentData)
  if (!parentParsed.success) {
    return {
      ok: false,
      error:
        parentParsed.error.issues[0]?.message ?? "Dati genitore non validi",
    }
  }

  const relationParsed = guardianRelationSchema.safeParse(relationData)
  if (!relationParsed.success) {
    return {
      ok: false,
      error:
        relationParsed.error.issues[0]?.message ?? "Dati relazione non validi",
    }
  }

  try {
    const duplicates = await findParentDuplicates(parentParsed.data, {
      acceptedIds: acceptedDuplicates,
      athleteId: athleteIdParsed.data,
    })
    if (duplicates.length > 0) return duplicatesFound(duplicates)

    const result = await prisma.$transaction(async (tx) => {
      const cleanedParent = cleanEmptyStrings(parentParsed.data)
      const parent = await tx.parent.create({
        data: cleanedParent,
        select: { id: true },
      })
      await clearPrimaryFlagsBeforeWrite(
        tx,
        athleteIdParsed.data,
        null,
        relationParsed.data
      )
      const pivot = await tx.athleteParent.create({
        data: {
          athleteId: athleteIdParsed.data,
          parentId: parent.id,
          ...relationParsed.data,
        },
        select: { id: true },
      })
      return { parentId: parent.id, pivotId: pivot.id }
    })
    await logAudit({
      userId,
      action: "PARENT_CREATE",
      entityType: "Parent",
      entityId: result.parentId,
      changes: { fields: Object.keys(parentParsed.data) },
    })
    await logAudit({
      userId,
      action: "GUARDIAN_LINK",
      entityType: "AthleteParent",
      entityId: result.pivotId,
      changes: { athleteId: athleteIdParsed.data, parentId: result.parentId, relationship: relationParsed.data.relationship },
    })
    revalidatePath(`${ATHLETES_PATH}/${athleteIdParsed.data}`)
    return { ok: true, data: { parentId: result.parentId } }
  } catch (error) {
    return { ok: false, error: mapPrismaError(error) }
  }
}

export async function unlinkGuardian(
  athleteParentId: string
): Promise<ActionResult> {
  const { userId } = await requireAdmin()

  const idParsed = uuidSchema.safeParse(athleteParentId)
  if (!idParsed.success) {
    return { ok: false, error: "Identificativo non valido" }
  }

  try {
    const pivot = await prisma.athleteParent.findUnique({
      where: { id: idParsed.data },
      select: { athleteId: true, parentId: true },
    })
    if (!pivot) {
      return { ok: false, error: "Collegamento non trovato" }
    }
    await prisma.athleteParent.delete({
      where: { id: idParsed.data },
    })
    await logAudit({
      userId,
      action: "GUARDIAN_UNLINK",
      entityType: "AthleteParent",
      entityId: idParsed.data,
      changes: { athleteId: pivot.athleteId, parentId: pivot.parentId },
    })
    revalidatePath(`${ATHLETES_PATH}/${pivot.athleteId}`)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mapPrismaError(error) }
  }
}

export async function updateGuardianRelation(
  athleteParentId: string,
  relationData: GuardianRelationValues
): Promise<ActionResult> {
  const { userId } = await requireAdmin()

  const idParsed = uuidSchema.safeParse(athleteParentId)
  if (!idParsed.success) {
    return { ok: false, error: "Identificativo non valido" }
  }

  const parsed = guardianRelationSchema.safeParse(relationData)
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Dati non validi",
    }
  }

  let changed: string[] = []
  let parentId: string | null = null
  try {
    const athleteId = await prisma.$transaction(async (tx) => {
      const existing = await tx.athleteParent.findUnique({
        where: { id: idParsed.data },
        select: {
          athleteId: true,
          parentId: true,
          relationship: true,
          isPrimaryContact: true,
          isPrimaryPayer: true,
          isPickupAuthorized: true,
          hasParentalAuthority: true,
        },
      })
      if (!existing) {
        return null
      }
      // Nell'audit solo i campi cambiati davvero (#53), non tutto il modulo
      changed = changedFields(existing, parsed.data)
      parentId = existing.parentId

      await clearPrimaryFlagsBeforeWrite(
        tx,
        existing.athleteId,
        idParsed.data,
        parsed.data
      )

      const pivot = await tx.athleteParent.update({
        where: { id: idParsed.data },
        data: parsed.data,
        select: { athleteId: true },
      })
      return pivot.athleteId
    })
    if (!athleteId) {
      return { ok: false, error: "Questo dato non esiste più: ricarica la pagina" }
    }
    await logAudit({
      userId,
      action: "GUARDIAN_LINK",
      entityType: "AthleteParent",
      entityId: idParsed.data,
      changes: { athleteId, update: true, fields: changed },
    })
    revalidatePath(`${ATHLETES_PATH}/${athleteId}`)
    // Il dialog si apre anche dalla scheda genitore
    if (parentId) revalidatePath(`/admin/parents/${parentId}`)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mapPrismaError(error) }
  }
}

export async function searchParentsForLinking(
  athleteId: string,
  search: string
) {
  await requireAdmin()

  const athleteIdParsed = uuidSchema.safeParse(athleteId)
  if (!athleteIdParsed.success) {
    return []
  }

  const byName = nameSearchWhere(search)
  if (!byName) return []

  return prisma.parent.findMany({
    where: {
      deletedAt: null,
      NOT: {
        athleteRelations: { some: { athleteId: athleteIdParsed.data } },
      },
      OR: [
        byName,
        { email: { contains: search.trim(), mode: "insensitive" } },
      ],
    },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
      _count: {
        select: {
          athleteRelations: {
            where: { athlete: { deletedAt: null } },
          },
        },
      },
    },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    take: 10,
  })
}
