"use server"

import { revalidatePath } from "next/cache"

import { Prisma } from "@prisma/client"

import { prisma } from "@/lib/prisma"
import { requireAdmin } from "@/lib/auth/require-admin"
import type { ActionResult, KeyedActionResult } from "@/lib/schemas/common"
import { uuidSchema } from "@/lib/schemas/common"
import {
  expenseCreateSchema,
  expenseUpdateSchema,
  type ExpenseCreateValues,
  type ExpenseUpdateValues,
} from "@/lib/schemas/expense"
import { fiscalYearForDate } from "@/lib/fiscal-years"
import { toDateOnly } from "@/lib/utils/date-only"
import { emptyToNull } from "@/lib/utils/empty-to-null"
import { formatDateShort, formatEuro } from "@/lib/utils/format"
import { logError } from "@/lib/logging/log-error"
import { GENERIC_ERROR_MESSAGE } from "@/lib/errors"
import { logAudit } from "@/lib/audit/log-audit"
import { changedFields } from "@/lib/audit/changed-fields"

const EXPENSES_PATH = "/admin/expenses"

function mapPrismaError(error: unknown): string {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") return "Spesa duplicata"
    if (error.code === "P2003") return "Un dato collegato non esiste più: ricarica la pagina e riprova"
    if (error.code === "P2025") return "Spesa non trovata"
  }
  logError("[expenses action] unexpected error", error)
  return GENERIC_ERROR_MESSAGE
}

// Anni dalla data della spesa, non dagli anni "correnti": stipendi e F24 di
// luglio-agosto sono dell'anno fiscale ma di nessun anno accademico
// (settembre-giugno). `expenseDate` è già un giorno di calendario.
async function resolveYearIds(
  expenseDate: Date,
): Promise<{ fiscalYearId: string; academicYearId: string | null }> {
  const [fiscalYear, academicYear] = await Promise.all([
    fiscalYearForDate(expenseDate),
    prisma.academicYear.findFirst({
      where: {
        startDate: { lte: expenseDate },
        endDate: { gte: expenseDate },
      },
      orderBy: { startDate: "desc" },
      select: { id: true },
    }),
  ])

  return {
    fiscalYearId: fiscalYear.id,
    academicYearId: academicYear?.id ?? null,
  }
}

// L'esito di un tentativo precedente con la stessa chiave (§17.58), come
// previousAttempt in register-payment.ts
async function previousAttempt(
  values: ExpenseCreateValues,
): Promise<KeyedActionResult<{ id: string }> | null> {
  const saved = await prisma.expense.findUnique({
    where: { idempotencyKey: values.idempotencyKey },
    select: {
      id: true,
      type: true,
      method: true,
      amountCents: true,
      expenseDate: true,
      description: true,
      recipient: true,
      notes: true,
      deletedAt: true,
    },
  })
  if (!saved) return null

  const what = `la spesa di ${formatEuro(saved.amountCents)} del ${formatDateShort(saved.expenseDate)} («${saved.description}»)`
  const again = "Per registrarne un'altra chiudi questa finestra e riaprila."
  if (saved.deletedAt) {
    return {
      ok: false,
      error: `Non ho registrato niente: ${what} era già arrivata al primo tentativo e poi è stata eliminata. ${again}`,
    }
  }
  const same =
    saved.type === values.type &&
    saved.method === values.method &&
    saved.amountCents === Math.round(values.amountEur * 100) &&
    saved.expenseDate.getTime() === toDateOnly(values.expenseDate).getTime() &&
    saved.description === values.description &&
    saved.recipient === emptyToNull(values.recipient) &&
    saved.notes === emptyToNull(values.notes)
  if (!same) {
    return {
      ok: false,
      error: `Non ho registrato niente: ${what} c'è già, è arrivata al primo tentativo con dati diversi da quelli scritti ora. ${again}`,
      existingId: saved.id,
    }
  }
  return { ok: true, data: { id: saved.id } }
}

export async function registerExpense(
  values: ExpenseCreateValues,
): Promise<KeyedActionResult<{ id: string }>> {
  const { userId } = await requireAdmin()

  const parsed = expenseCreateSchema.safeParse(values)
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Dati non validi",
    }
  }

  const expenseDate = toDateOnly(parsed.data.expenseDate)
  const amountCents = Math.round(parsed.data.amountEur * 100)

  try {
    const earlier = await previousAttempt(parsed.data)
    if (earlier) {
      revalidatePath(EXPENSES_PATH)
      return earlier
    }

    const years = await resolveYearIds(expenseDate)
    const created = await prisma.expense.create({
      data: {
        fiscalYearId: years.fiscalYearId,
        academicYearId: years.academicYearId,
        type: parsed.data.type,
        amountCents,
        method: parsed.data.method,
        expenseDate,
        description: parsed.data.description,
        recipient: emptyToNull(parsed.data.recipient),
        notes: emptyToNull(parsed.data.notes),
        idempotencyKey: parsed.data.idempotencyKey,
      },
      select: { id: true },
    })

    await logAudit({
      userId,
      action: "EXPENSE_CREATE",
      entityType: "Expense",
      entityId: created.id,
      changes: { type: parsed.data.type, amountCents },
    })
    revalidatePath(EXPENSES_PATH)
    return { ok: true, data: { id: created.id } }
  } catch (error) {
    // Due invii insieme: il secondo si ferma sull'indice unico
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const concurrent = await previousAttempt(parsed.data).catch(() => null)
      if (concurrent) return concurrent
    }
    return { ok: false, error: mapPrismaError(error) }
  }
}

export async function updateExpense(
  expenseId: string,
  values: ExpenseUpdateValues,
): Promise<ActionResult> {
  const { userId } = await requireAdmin()

  const idParsed = uuidSchema.safeParse(expenseId)
  if (!idParsed.success) {
    return { ok: false, error: "Identificativo spesa non valido" }
  }

  const parsed = expenseUpdateSchema.safeParse(values)
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Dati non validi",
    }
  }

  const existing = await prisma.expense.findFirst({
    where: { id: idParsed.data, deletedAt: null },
  })
  if (!existing) {
    return { ok: false, error: "Spesa non trovata" }
  }

  const expenseDate = toDateOnly(parsed.data.expenseDate)
  const amountCents = Math.round(parsed.data.amountEur * 100)

  try {
    const years = await resolveYearIds(expenseDate)
    const data = {
        fiscalYearId: years.fiscalYearId,
        academicYearId: years.academicYearId,
        type: parsed.data.type,
        amountCents,
        method: parsed.data.method,
        expenseDate,
        description: parsed.data.description,
        recipient: emptyToNull(parsed.data.recipient),
        notes: emptyToNull(parsed.data.notes),
    }
    await prisma.expense.update({ where: { id: idParsed.data }, data })

    await logAudit({
      userId,
      action: "EXPENSE_UPDATE",
      entityType: "Expense",
      entityId: idParsed.data,
      changes: { fields: changedFields(existing, data), amountCents },
    })
    revalidatePath(EXPENSES_PATH)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mapPrismaError(error) }
  }
}

export async function deleteExpense(
  expenseId: string,
): Promise<ActionResult> {
  const { userId } = await requireAdmin()

  const idParsed = uuidSchema.safeParse(expenseId)
  if (!idParsed.success) {
    return { ok: false, error: "Identificativo spesa non valido" }
  }

  const existing = await prisma.expense.findFirst({
    where: { id: idParsed.data, deletedAt: null },
    select: { id: true },
  })
  if (!existing) {
    return { ok: false, error: "Spesa non trovata" }
  }

  try {
    await prisma.expense.update({
      where: { id: idParsed.data },
      data: { deletedAt: new Date() },
    })

    await logAudit({
      userId,
      action: "EXPENSE_SOFT_DELETE",
      entityType: "Expense",
      entityId: idParsed.data,
      changes: undefined,
    })
    revalidatePath(EXPENSES_PATH)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mapPrismaError(error) }
  }
}
