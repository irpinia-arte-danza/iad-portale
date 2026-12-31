"use server"

import { revalidatePath } from "next/cache"
import { Prisma, UserRole } from "@prisma/client"

import { prisma } from "@/lib/prisma"
import { alignLoginEmail, saveWithLoginEmail } from "@/lib/auth/login-email"
import {
  LOGIN_EMAIL_FIELD,
  type LoginEmailConfirmation,
} from "@/lib/auth/login-email-types"
import { requireAdmin } from "@/lib/auth/require-admin"
import type { ActionResult } from "@/lib/schemas/common"
import { uuidSchema } from "@/lib/schemas/common"
import {
  athleteCreateSchema,
  athleteUpdateSchema,
  type AthleteCreateValues,
  type AthleteUpdateValues,
} from "@/lib/schemas/athlete"
import {
  newDaughterGuardianSchema,
  type NewDaughterGuardian,
} from "@/lib/schemas/guardian"
import { logError } from "@/lib/logging/log-error"
import { FISCAL_CODE_TAKEN, GENERIC_ERROR_MESSAGE } from "@/lib/errors"
import { duplicatesFound, type DuplicatesFound } from "@/lib/people/duplicates"
import { findAthleteDuplicates, fiscalCodeOwner } from "@/lib/people/find-duplicates"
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
    if (error.code === "P2002") {
      const target = (error.meta?.target as string[] | undefined) ?? []
      return target.includes("email") ? "Email già in uso" : FISCAL_CODE_TAKEN
    }
    if (error.code === "P2025") return "Allieva non trovata"
    if (error.code === "P2003") return "Un dato collegato non esiste più: ricarica la pagina e riprova"
  }
  logError("[athletes action] unexpected error", error)
  return GENERIC_ERROR_MESSAGE
}

export async function createAthlete(
  values: AthleteCreateValues,
  {
    acceptedDuplicates = [],
    guardian,
  }: {
    // Schede simili già viste: «È un'altra persona»
    acceptedDuplicates?: string[]
    // «Aggiungi figlia» dalla scheda del genitore: nasce già collegata
    guardian?: NewDaughterGuardian
  } = {}
): Promise<ActionResult<{ id: string }> | DuplicatesFound> {
  const { userId } = await requireAdmin()

  const parsed = athleteCreateSchema.safeParse(values)
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Dati non validi",
    }
  }

  const guardianParsed = newDaughterGuardianSchema.optional().safeParse(guardian)
  if (!guardianParsed.success) {
    return { ok: false, error: "Scegli il grado di parentela" }
  }
  const link = guardianParsed.data

  try {
    const duplicates = await findAthleteDuplicates(
      parsed.data,
      acceptedDuplicates
    )
    if (duplicates.length > 0) return duplicatesFound(duplicates)

    if (link) {
      const parent = await prisma.parent.findUnique({
        where: { id: link.parentId, deletedAt: null },
        select: { id: true },
      })
      if (!parent) {
        return { ok: false, error: "Il genitore non c'è più: ricarica la pagina" }
      }
    }

    const cleaned = cleanEmptyStrings(parsed.data)
    // Allieva e collegamento insieme: o tutti e due o nessuno. È il primo
    // genitore, quindi è anche il contatto e chi paga
    const athlete = await prisma.athlete.create({
      data: {
        ...cleaned,
        ...(link
          ? {
              parentRelations: {
                create: {
                  parentId: link.parentId,
                  relationship: link.relationship,
                  isPrimaryContact: true,
                  isPrimaryPayer: true,
                  isPickupAuthorized: true,
                  hasParentalAuthority: true,
                },
              },
            }
          : {}),
      },
      select: { id: true, parentRelations: { select: { id: true } } },
    })
    await logAudit({
      userId,
      action: "ATHLETE_CREATE",
      entityType: "Athlete",
      entityId: athlete.id,
      changes: { fields: Object.keys(cleaned) },
    })
    if (link) {
      await logAudit({
        userId,
        action: "GUARDIAN_LINK",
        entityType: "AthleteParent",
        entityId: athlete.parentRelations[0].id,
        changes: {
          athleteId: athlete.id,
          parentId: link.parentId,
          relationship: link.relationship,
        },
      })
      revalidatePath(`/admin/parents/${link.parentId}`)
    }
    revalidatePath(ATHLETES_PATH)
    return { ok: true, data: { id: athlete.id } }
  } catch (error) {
    return { ok: false, error: mapPrismaError(error) }
  }
}

export async function updateAthlete(
  id: string,
  values: AthleteUpdateValues,
  // L'admin ha visto con quale email entrerà e ha detto sì
  options: { loginEmailConfirmed?: boolean } = {},
): Promise<ActionResult | DuplicatesFound | LoginEmailConfirmation> {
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
    const owners = await fiscalCodeOwner(
      "athlete",
      cleaned.fiscalCode,
      idParsed.data
    )
    if (owners.length > 0) return duplicatesFound(owners)

    const before = await prisma.athlete.findUnique({
      where: { id: idParsed.data },
    })
    // Con un accesso, l'email della scheda è anche quella con cui si entra:
    // cambiano insieme, dopo un sì esplicito (login-email.ts)
    const saved = await saveWithLoginEmail({
      kind: "ATHLETE",
      accountId: before?.userId ?? null,
      before: before?.email ?? null,
      after: parsed.data.email,
      confirmed: options.loginEmailConfirmed === true,
      save: (tx) =>
        tx.athlete.update({
          where: { id: idParsed.data, deletedAt: null },
          data: cleaned,
        }),
    })
    if (!saved.ok) return saved
    await logAudit({
      userId,
      action: "ATHLETE_UPDATE",
      entityType: "Athlete",
      entityId: idParsed.data,
      changes: {
        fields: [
          ...changedFields(before, cleaned),
          ...(saved.loginChanged ? [LOGIN_EMAIL_FIELD] : []),
        ],
      },
    })
    revalidatePath(ATHLETES_PATH)
    revalidatePath(`${ATHLETES_PATH}/${idParsed.data}`)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mapPrismaError(error) }
  }
}

// Schede in cui le due email erano già diverse (vedi alignParentLoginEmail)
export async function alignAthleteLoginEmail(id: string): Promise<ActionResult> {
  const { userId } = await requireAdmin()

  const idParsed = uuidSchema.safeParse(id)
  if (!idParsed.success) {
    return { ok: false, error: "Identificativo non valido" }
  }

  try {
    const athlete = await prisma.athlete.findFirst({
      where: { id: idParsed.data, deletedAt: null },
      select: { userId: true, email: true },
    })
    if (!athlete?.userId || !athlete.email) {
      return { ok: false, error: "Allieva non trovata" }
    }
    const login = await alignLoginEmail("ATHLETE", athlete.userId, athlete.email)
    if (!login.ok) return login
    if (login.loginChanged) {
      await logAudit({
        userId,
        action: "ATHLETE_UPDATE",
        entityType: "Athlete",
        entityId: idParsed.data,
        changes: { fields: [LOGIN_EMAIL_FIELD] },
      })
    }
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
