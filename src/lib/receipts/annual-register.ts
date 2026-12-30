import { Prisma, ReceiptStatus } from "@prisma/client"

import { requireAdmin } from "@/lib/auth/require-admin"
import { deductionOutcome } from "@/lib/payments/traceability"
import { prisma } from "@/lib/prisma"
import { PAYMENT_METHOD_LABELS } from "@/lib/schemas/payment"
import type { XlsxSheet } from "@/lib/utils/excel"
import { formatDateShort } from "@/lib/utils/format"

import { parseReceiptLines } from "./receipt-document"
import { calendarYearRange, type Reconciliation } from "./reconciliation"

// ─────────────────────────────────────────────────────────────────────────
// 04_Ricevute_{anno}.xlsx: il registro delle ricevute per il commercialista.
// Una riga per ricevuta emessa nell'anno, annullate comprese (il numero
// resta), con i dati congelati sul documento. L'importo delle annullate sta in
// una colonna sua: la somma di «Importo» è il totale delle valide.
// ─────────────────────────────────────────────────────────────────────────

const registerItem = Prisma.validator<Prisma.ReceiptDefaultArgs>()({
  select: {
    receiptNumber: true,
    issueDate: true,
    status: true,
    payerName: true,
    payerFiscalCode: true,
    athleteName: true,
    description: true,
    lines: true,
    amountCents: true,
    payment: {
      select: {
        method: true,
        paymentDate: true,
        athlete: { select: { dateOfBirth: true } },
      },
    },
  },
})

export type RegisterReceipt = Prisma.ReceiptGetPayload<typeof registerItem>

export async function getAnnualReceipts(year: number): Promise<RegisterReceipt[]> {
  await requireAdmin()
  return prisma.receipt.findMany({
    where: { issueDate: calendarYearRange(year) },
    ...registerItem,
    // Ordine di numero: la numerazione riparte, quindi prima la data
    orderBy: [{ issueDate: "asc" }, { sequence: "asc" }, { createdAt: "asc" }],
  })
}

const eur = (cents: number) => Number((cents / 100).toFixed(2))

// La causale del documento: singola, o le righe se copre più scadenze
function causale(r: RegisterReceipt): string {
  const lines = parseReceiptLines(r.lines)
  if (lines) return lines.map((line) => line.description).join(" + ")
  return r.description ?? ""
}

// La stessa regola della dicitura sul PDF. Un'annullata non si detrae
function isDeductible(r: RegisterReceipt): boolean {
  if (r.status !== ReceiptStatus.VALID || !r.payment) return false
  return (
    deductionOutcome({
      methods: [r.payment.method],
      dateOfBirth: r.payment.athlete.dateOfBirth,
      paymentDate: r.payment.paymentDate,
    }) === "DEDUCTIBLE"
  )
}

export function buildReceiptsSheet(
  receipts: RegisterReceipt[],
  quadratura: Reconciliation,
): XlsxSheet {
  const { year } = quadratura
  const valid = receipts.filter((r) => r.status === ReceiptStatus.VALID)
  const total = valid.reduce((sum, r) => sum + (r.amountCents ?? 0), 0)
  const line = (label: string, part: { count: number; cents: number }) => [
    label,
    eur(part.cents),
    part.count,
  ]

  return {
    name: "Ricevute",
    preamble: [
      [`Quadratura ${year}`, "Importo (€)", "Numero"],
      line(`Entrate ${year}`, quadratura.income),
      line("Ricevute emesse", quadratura.receipts),
      line("Pagamenti senza ricevuta", quadratura.missing),
      ...(quadratura.receiptedElsewhere.count > 0
        ? [
            line(
              `Pagamenti ${year} con ricevuta di un altro anno`,
              quadratura.receiptedElsewhere,
            ),
          ]
        : []),
      ...(quadratura.forOtherYears.count > 0
        ? [
            line(
              `Ricevute ${year} per pagamenti di un altro anno`,
              quadratura.forOtherYears,
            ),
          ]
        : []),
      ...(quadratura.unexplainedCents !== 0
        ? [["Differenza da controllare", eur(quadratura.unexplainedCents)]]
        : []),
      [],
    ],
    headers: [
      "Numero",
      "Data di emissione",
      "Pagante",
      "Codice fiscale del pagante",
      "Allieva",
      "Causale",
      "Importo (€)",
      "Importo annullato (€)",
      "Metodo",
      "Detraibile",
      "Stato",
      "Data del pagamento",
    ],
    rows: [
      ...receipts.map((r) => [
        r.receiptNumber,
        formatDateShort(r.issueDate),
        r.payerName ?? "",
        r.payerFiscalCode ?? "",
        r.athleteName ?? "",
        causale(r),
        r.status === ReceiptStatus.VALID ? eur(r.amountCents ?? 0) : null,
        r.status === ReceiptStatus.VALID ? null : eur(r.amountCents ?? 0),
        r.payment ? PAYMENT_METHOD_LABELS[r.payment.method] : "",
        isDeductible(r) ? "sì" : "no",
        r.status === ReceiptStatus.VALID ? "valida" : "annullata",
        r.payment ? formatDateShort(r.payment.paymentDate) : "",
      ]),
      ["Totale ricevute valide", "", "", "", "", "", eur(total)],
    ],
    columnWidths: [40, 18, 26, 26, 26, 48, 12, 20, 14, 11, 11, 19],
  }
}
