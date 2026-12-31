import "server-only"

import type { Prisma } from "@prisma/client"

import { ACTIVE_ENROLLMENT } from "@/lib/enrollments/active-enrollment"
import { monthKey } from "@/lib/fees/monthly-due-dates"
import { countRates, type UnpaidRatesQuestion } from "@/lib/fees/unpaid-rates"
import { prisma } from "@/lib/prisma"
import { todayDateOnly } from "@/lib/utils/date-only"
import { formatEuro, formatMeseIt } from "@/lib/utils/format"

// ─────────────────────────────────────────────────────────────────────────
// Il contributo mensile di un corso cambia: che ne è delle rate già create.
//
// «Importo vecchio» vuol dire proprio quello del corso prima del cambio: una
// rata ridotta a mano per una famiglia non si tocca.
// ─────────────────────────────────────────────────────────────────────────

function unpaidAtFee(courseId: string, feeCents: number) {
  return {
    feeType: "MONTHLY",
    deletedAt: null,
    status: { in: ["DUE", "OVERDUE"] },
    paymentId: null,
    amountCents: feeCents,
    courseEnrollment: { courseId, ...ACTIVE_ENROLLMENT },
  } satisfies Prisma.PaymentScheduleWhereInput
}

export function courseFeeQuestion(
  dueDates: Date[],
  oldFeeCents: number,
  newFeeCents: number,
  today: Date = todayDateOnly(),
): UnpaidRatesQuestion | null {
  if (dueDates.length === 0) return null

  const months = new Map<string, { key: string; label: string; count: number }>()
  for (const date of [...dueDates].sort((a, b) => a.getTime() - b.getTime())) {
    const key = monthKey(date)
    const month = months.get(key) ?? { key, label: formatMeseIt(date), count: 0 }
    month.count += 1
    months.set(key, month)
  }

  const before = formatEuro(oldFeeCents)
  const after = formatEuro(newFeeCents)
  return {
    title: `${countRates(dueDates.length)} ${dueDates.length === 1 ? "è" : "sono"} ancora da ${before}`,
    details: [],
    keepText:
      newFeeCents > 0
        ? `Restano da ${before}. I ${after} valgono per chi si iscrive da adesso in poi.`
        : `Restano da ${before}. Se non sono più dovute, segnalo nella scheda di ogni allieva.`,
    // Una rata da zero euro non esiste: si segna «non dovuta»
    updateText: newFeeCents > 0 ? `Passano a ${after}, dal mese che scegli.` : null,
    months: [...months.values()],
    // Dal prossimo mese: le rate in ritardo e quella in corso le famiglie le
    // hanno già viste a quell'importo
    defaultMonth:
      [...months.keys()].find((key) => key > monthKey(today)) ??
      [...months.keys()].at(-1),
  }
}

export async function askCourseFeeChange(
  courseId: string,
  oldFeeCents: number,
  newFeeCents: number,
): Promise<UnpaidRatesQuestion | null> {
  // Corso gratuito prima: non ci sono rate
  if (oldFeeCents === newFeeCents || oldFeeCents <= 0) return null
  const rates = await prisma.paymentSchedule.findMany({
    where: unpaidAtFee(courseId, oldFeeCents),
    select: { dueDate: true },
  })
  return courseFeeQuestion(
    rates.map((r) => r.dueDate),
    oldFeeCents,
    newFeeCents,
  )
}

// Porta al nuovo importo le rate non pagate dal mese scelto in poi, con una
// riga di audit ciascuna come per la correzione a mano. Torna quante.
export async function applyCourseFeeToRates(
  tx: Prisma.TransactionClient,
  params: {
    courseId: string
    oldFeeCents: number
    newFeeCents: number
    from?: string
    userId: string
  },
): Promise<number> {
  const { courseId, oldFeeCents, newFeeCents, from, userId } = params
  if (newFeeCents <= 0 || oldFeeCents === newFeeCents) return 0

  const updated = await tx.paymentSchedule.updateManyAndReturn({
    where: {
      ...unpaidAtFee(courseId, oldFeeCents),
      ...(from ? { dueDate: { gte: new Date(`${from}-01T00:00:00Z`) } } : {}),
    },
    data: { amountCents: newFeeCents },
    select: { id: true, dueDate: true },
  })
  if (updated.length > 0) {
    await tx.auditLog.createMany({
      data: updated.map((rate) => ({
        userId,
        action: "SCHEDULE_AMOUNT_UPDATE" as const,
        entityType: "PaymentSchedule",
        entityId: rate.id,
        changes: {
          courseId,
          dueDate: rate.dueDate.toISOString().slice(0, 10),
          amountCentsBefore: oldFeeCents,
          amountCentsAfter: newFeeCents,
          reason: "Contributo del corso cambiato",
        },
      })),
    })
  }
  return updated.length
}
