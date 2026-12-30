import { PaymentStatus, ReceiptStatus, type Prisma } from "@prisma/client"

import { MISSING_RECEIPT_WHERE } from "@/app/(admin)/admin/payments/queries"
import { requireAdmin } from "@/lib/auth/require-admin"
import { PAGAMENTI_SENZA_RICEVUTA_HREF } from "@/lib/dashboard/todo-tiles"
import { prisma } from "@/lib/prisma"

// ─────────────────────────────────────────────────────────────────────────
// Entrate e ricevute dello stesso anno.
//
// Le entrate vanno per data del pagamento, le ricevute per data di
// emissione. A cavallo d'anno non coincidono: un pagamento del 30 dicembre
// con la ricevuta del 4 gennaio è un'entrata del 2026 e una ricevuta del
// 2027. Quelle righe si dicono a parte, altrimenti la differenza sembra un
// errore:
//   entrate − ricevute = senza ricevuta
//                        + pagamenti con ricevuta in un altro anno
//                        − ricevute per pagamenti di un altro anno
// Quello che resta (unexplainedCents) deve essere zero.
// ─────────────────────────────────────────────────────────────────────────

export type AmountCount = { count: number; cents: number }

export type Reconciliation = {
  year: number
  income: AmountCount
  receipts: AmountCount
  missing: AmountCount
  // Pagamenti dell'anno con la ricevuta emessa in un altro anno
  receiptedElsewhere: AmountCount
  // Ricevute dell'anno per pagamenti di un altro anno
  forOtherYears: AmountCount
  unexplainedCents: number
}

export function unexplained(
  r: Omit<Reconciliation, "year" | "unexplainedCents">,
): number {
  return (
    r.income.cents -
    r.receipts.cents -
    r.missing.cents -
    r.receiptedElsewhere.cents +
    r.forOtherYears.cents
  )
}

// Colonne @db.Date: giorni UTC
export function calendarYearRange(year: number): { gte: Date; lt: Date } {
  return {
    gte: new Date(Date.UTC(year, 0, 1)),
    lt: new Date(Date.UTC(year + 1, 0, 1)),
  }
}

export function missingReceiptHref(year: number): string {
  return `${PAGAMENTI_SENZA_RICEVUTA_HREF}&anno=${year}`
}

export async function getReconciliation(year: number): Promise<Reconciliation> {
  await requireAdmin()
  const range = calendarYearRange(year)

  const payments = async (where: Prisma.PaymentWhereInput) => {
    const r = await prisma.payment.aggregate({
      where: { AND: [{ paymentDate: range }, where] },
      _count: { _all: true },
      _sum: { amountCents: true },
    })
    return { count: r._count._all, cents: r._sum.amountCents ?? 0 }
  }
  const receipts = async (where: Prisma.ReceiptWhereInput) => {
    const r = await prisma.receipt.aggregate({
      where: { AND: [{ issueDate: range, status: ReceiptStatus.VALID }, where] },
      _count: { _all: true },
      _sum: { amountCents: true },
    })
    return { count: r._count._all, cents: r._sum.amountCents ?? 0 }
  }
  const collected = { deletedAt: null, status: PaymentStatus.PAID }

  const [income, issued, missing, receiptedElsewhere, forOtherYears] =
    await Promise.all([
      payments(collected),
      receipts({}),
      // Lo stesso predicato del riquadro in dashboard e dell'elenco che si
      // apre con «Vedi»
      payments(MISSING_RECEIPT_WHERE),
      payments({
        ...collected,
        receipt: { is: { status: ReceiptStatus.VALID, NOT: { issueDate: range } } },
      }),
      receipts({ payment: { is: { NOT: { paymentDate: range } } } }),
    ])

  const parts = {
    income,
    receipts: issued,
    missing,
    receiptedElsewhere,
    forOtherYears,
  }
  return { year, ...parts, unexplainedCents: unexplained(parts) }
}
