"use server"

import { revalidatePath } from "next/cache"

import { Prisma, UserRole } from "@prisma/client"

import { prisma } from "@/lib/prisma"
import { sendAccessInviteCore } from "@/lib/auth/access-emails"
import { normalizeEmail, type AccessInviteResult } from "@/lib/auth/access-status-types"
import { applyLoginEmail, planParentLoginEmail } from "@/lib/auth/login-email"
import {
  loginEmailConfirmation,
  type LoginEmailConfirmation,
} from "@/lib/auth/login-email-types"
import { requireAdmin } from "@/lib/auth/require-admin"
import type { ActionResult } from "@/lib/schemas/common"
import { uuidSchema } from "@/lib/schemas/common"
import {
  PARENT_EMAIL_WITH_ACCESS,
  parentCreateSchema,
  parentUpdateSchema,
  type ParentCreateValues,
  type ParentUpdateValues,
} from "@/lib/schemas/parent"
import { duplicatesFound, type DuplicatesFound } from "@/lib/people/duplicates"
import { findParentDuplicates, fiscalCodeOwner } from "@/lib/people/find-duplicates"
import { logError } from "@/lib/logging/log-error"
import { FISCAL_CODE_TAKEN, GENERIC_ERROR_MESSAGE } from "@/lib/errors"
import { logAudit } from "@/lib/audit/log-audit"
import { changedFields } from "@/lib/audit/changed-fields"

const PARENTS_PATH = "/admin/parents"
// Nell'audit: è cambiata anche l'email con cui entra
const LOGIN_EMAIL_FIELD = "loginEmail"

function cleanEmptyStrings<T extends Record<string, unknown>>(data: T): T {
  const cleaned: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(data)) {
    cleaned[key] = typeof value === "string" && value === "" ? null : value
  }
  return cleaned as T
}

function mapPrismaError(error: unknown): string {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      const target = (error.meta?.target as string[] | undefined) ?? []
      if (target.includes("fiscal_code")) return FISCAL_CODE_TAKEN
      if (target.includes("email")) return "Email già in uso"
      return "Valore duplicato"
    }
    if (error.code === "P2025") return "Genitore non trovato"
    if (error.code === "P2003") return "Un dato collegato non esiste più: ricarica la pagina e riprova"
  }
  logError("[parents action] unexpected error", error)
  return GENERIC_ERROR_MESSAGE
}

// Creare un genitore NON invia nulla: l'accesso al portale è un'azione
// esplicita e ripetibile (sendAccessInvite), da lanciare a dati completi.
export async function createParent(
  values: ParentCreateValues,
  // Schede simili già viste: «Crea lo stesso»
  acceptedDuplicates: string[] = []
): Promise<ActionResult<{ id: string }> | DuplicatesFound> {
  const { userId } = await requireAdmin()

  const parsed = parentCreateSchema.safeParse(values)
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dati non validi" }
  }

  try {
    const duplicates = await findParentDuplicates(parsed.data, {
      acceptedIds: acceptedDuplicates,
    })
    if (duplicates.length > 0) return duplicatesFound(duplicates)

    const parent = await prisma.parent.create({
      data: cleanEmptyStrings(parsed.data),
      select: { id: true },
    })

    await logAudit({
      userId,
      action: "PARENT_CREATE",
      entityType: "Parent",
      entityId: parent.id,
      changes: { fields: Object.keys(parsed.data) },
    })
    revalidatePath(PARENTS_PATH)
    return { ok: true, data: { id: parent.id } }
  } catch (error) {
    return { ok: false, error: mapPrismaError(error) }
  }
}

export async function updateParent(
  id: string,
  values: ParentUpdateValues,
  // L'admin ha visto con quale email entrerà il genitore e ha detto sì
  options: { loginEmailConfirmed?: boolean } = {}
): Promise<ActionResult | DuplicatesFound | LoginEmailConfirmation> {
  const { userId } = await requireAdmin()

  const idParsed = uuidSchema.safeParse(id)
  if (!idParsed.success) {
    return { ok: false, error: "Identificativo non valido" }
  }

  const parsed = parentUpdateSchema.safeParse(values)
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dati non validi" }
  }

  try {
    const before = await prisma.parent.findUnique({
      where: { id: idParsed.data },
    })
    if (before?.userId && parsed.data.email === "") {
      return { ok: false, error: PARENT_EMAIL_WITH_ACCESS }
    }
    const owners = await fiscalCodeOwner(
      "parent",
      parsed.data.fiscalCode,
      idParsed.data
    )
    if (owners.length > 0) return duplicatesFound(owners)
    // Con un accesso, l'email della scheda è anche quella con cui si entra:
    // cambiano insieme, dopo un sì esplicito (login-email.ts)
    const accountId = before?.userId ?? null
    const newEmail = normalizeEmail(parsed.data.email)
    const login =
      accountId && newEmail && newEmail !== normalizeEmail(before?.email)
        ? await planParentLoginEmail(accountId, newEmail)
        : null
    if (login && !login.ok) return login
    const loginChange = login?.change ?? null
    if (loginChange && options.loginEmailConfirmed !== true) {
      return loginEmailConfirmation(loginChange)
    }
    const save = (tx: Prisma.TransactionClient) =>
      tx.parent.update({
        where: { id: idParsed.data, deletedAt: null },
        data: cleanEmptyStrings(parsed.data),
      })
    if (accountId && loginChange) {
      const failure = await applyLoginEmail(accountId, loginChange, save)
      if (failure) return { ok: false, error: failure }
    } else {
      await save(prisma)
    }
    await logAudit({
      userId,
      action: "PARENT_UPDATE",
      entityType: "Parent",
      entityId: idParsed.data,
      changes: {
        fields: [
          ...changedFields(before, cleanEmptyStrings(parsed.data)),
          ...(loginChange ? [LOGIN_EMAIL_FIELD] : []),
        ],
      },
    })
    revalidatePath(PARENTS_PATH)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mapPrismaError(error) }
  }
}

// Schede in cui le due email erano già diverse (cambiate prima che andassero
// insieme): il genitore entra con quella della scheda. La conferma la chiede
// il tasto, che mostra entrambe.
export async function alignParentLoginEmail(id: string): Promise<ActionResult> {
  const { userId } = await requireAdmin()

  const idParsed = uuidSchema.safeParse(id)
  if (!idParsed.success) {
    return { ok: false, error: "Identificativo non valido" }
  }

  try {
    const parent = await prisma.parent.findFirst({
      where: { id: idParsed.data, deletedAt: null },
      select: { userId: true, email: true },
    })
    if (!parent?.userId || !parent.email) {
      return { ok: false, error: "Genitore non trovato" }
    }
    const login = await planParentLoginEmail(parent.userId, parent.email)
    if (!login.ok) return login
    if (login.change) {
      const failure = await applyLoginEmail(parent.userId, login.change, async () => {})
      if (failure) return { ok: false, error: failure }
      await logAudit({
        userId,
        action: "PARENT_UPDATE",
        entityType: "Parent",
        entityId: idParsed.data,
        changes: { fields: [LOGIN_EMAIL_FIELD] },
      })
    }
    revalidatePath(PARENTS_PATH)
    revalidatePath(`${PARENTS_PATH}/${idParsed.data}`)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mapPrismaError(error) }
  }
}

export async function softDeleteParent(id: string): Promise<ActionResult> {
  const { userId } = await requireAdmin()

  const idParsed = uuidSchema.safeParse(id)
  if (!idParsed.success) {
    return { ok: false, error: "Identificativo non valido" }
  }

  try {
    const parent = await prisma.parent.findUnique({
      where: { id: idParsed.data },
      select: { deletedAt: true, userId: true },
    })

    if (!parent || parent.deletedAt !== null) {
      return { ok: false, error: "Genitore non trovato" }
    }

    const activeLinks = await prisma.athleteParent.count({
      where: {
        parentId: idParsed.data,
        athlete: { deletedAt: null },
      },
    })

    if (activeLinks > 0) {
      return {
        ok: false,
        error: `Impossibile eliminare: genitore ha ${activeLinks} ${
          activeLinks === 1 ? "allieva attiva collegata" : "allieve attive collegate"
        }`,
      }
    }

    await prisma.$transaction([
      prisma.parent.update({
        where: { id: idParsed.data },
        data: { deletedAt: new Date() },
      }),
      // Nel cestino = niente accesso al portale. L'utente viene riattivato
      // al ripristino (cestino/actions.ts).
      ...(parent.userId
        ? [
            prisma.user.updateMany({
              where: { id: parent.userId, role: UserRole.PARENT },
              data: { isActive: false },
            }),
          ]
        : []),
    ])

    await logAudit({
      userId,
      action: "PARENT_SOFT_DELETE",
      entityType: "Parent",
      entityId: idParsed.data,
      changes: undefined,
    })
    revalidatePath(PARENTS_PATH)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mapPrismaError(error) }
  }
}

// "Invia accesso" / "Reinvia accesso". Ripetibile: ogni invio genera un link
// nuovo e invalida il precedente. skipRevalidate per l'invio multiplo, che
// aggiorna la pagina una sola volta alla fine.
export async function sendAccessInvite(
  parentId: string,
  options?: { skipRevalidate?: boolean },
): Promise<AccessInviteResult> {
  const { userId } = await requireAdmin()

  const idParsed = uuidSchema.safeParse(parentId)
  if (!idParsed.success) {
    return { ok: false, code: "NOT_FOUND", error: "Identificativo non valido" }
  }

  const result = await sendAccessInviteCore({
    kind: "PARENT",
    profileId: idParsed.data,
    adminUserId: userId,
  })

  if (!options?.skipRevalidate) {
    revalidatePath(PARENTS_PATH)
    revalidatePath(`${PARENTS_PATH}/${idParsed.data}`)
  }
  return result
}
