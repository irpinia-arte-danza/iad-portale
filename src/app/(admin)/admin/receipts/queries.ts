import { Prisma, ReceiptStatus } from "@prisma/client"

import { requireAdmin } from "@/lib/auth/require-admin"
import { todayInRome } from "@/lib/receipts/numbering"
import {
  deliveryLabel,
  type DeliveryTone,
  type DeliveryState,
} from "@/lib/receipts/delivery"
import {
  getDeliveryStates,
  receiptIdsToDeliver,
} from "@/lib/receipts/delivery-status"
import {
  receiptEmailBlocker,
  type ReceiptEmailState,
} from "@/lib/receipts/receipt-email"
import { getReceiptEmailStates } from "@/lib/receipts/receipt-email-status"
import {
  getReceiptRecipients,
  type ReceiptRecipient,
} from "@/lib/receipts/receipt-recipient"
import { prisma } from "@/lib/prisma"
import {
  frozenNameSearchWhere,
  nameSearchWhere,
} from "@/lib/search/person-search"
import { listNameOrFrozen } from "@/lib/utils/person-name"

// Il chip attivo nell'elenco
export type ReceiptDeliveryFilter =
  | "da-consegnare"
  | "consegnate"
  | "annullate"
  | "tutte"

export const RECEIPT_DELIVERY_FILTERS: ReceiptDeliveryFilter[] = [
  "da-consegnare",
  "consegnate",
  "annullate",
  "tutte",
]

export function parseReceiptDeliveryFilter(
  value: string | undefined,
): ReceiptDeliveryFilter {
  return RECEIPT_DELIVERY_FILTERS.includes(value as ReceiptDeliveryFilter)
    ? (value as ReceiptDeliveryFilter)
    : "da-consegnare"
}

export type ReceiptListFilters = {
  // Vale per consegnate, annullate, tutte e per i totali. "Da consegnare" lo
  // ignora: una ricevuta non consegnata resta da fare anche l'anno dopo.
  year: number
  stato?: ReceiptDeliveryFilter
  // Cercando, l'anno non conta: a gennaio la ricevuta di dicembre si trova
  search?: string
  page?: number
}

export const RECEIPTS_PAGE_SIZE = 50

const receiptListItem = Prisma.validator<Prisma.ReceiptDefaultArgs>()({
  select: {
    id: true,
    receiptNumber: true,
    sequence: true,
    issueDate: true,
    status: true,
    payerName: true,
    athleteName: true,
    amountCents: true,
    cancelledAt: true,
    // Il pagante congelato è una stringa sola: `payerId` è il genitore, e
    // serve a scrivere "Cognome Nome" nell'elenco senza toccare il dato
    // salvato sulla ricevuta (vedi listNameOrFrozen)
    payerId: true,
    payment: {
      select: {
        id: true,
        athleteId: true,
        paymentDate: true,
        amountCents: true,
        athlete: { select: { firstName: true, lastName: true } },
      },
    },
  },
})

export type ReceiptListItem = Prisma.ReceiptGetPayload<typeof receiptListItem>

// Riga dell'elenco con lo stato dell'invio, ricavato da EmailLog
export type ReceiptListRow = ReceiptListItem & {
  // Nomi come li scrivono gli altri elenchi: "Cognome Nome" quando
  // l'anagrafica c'è ancora, altrimenti il dato congelato della ricevuta
  athleteListName: string | null
  payerListName: string | null
  emailState: ReceiptEmailState
  // A chi si manda, e dove si aggiunge o si corregge l'email del pagante
  recipient: ReceiptRecipient
  // Motivo per cui non si può inviare (annullata, pagante senza email); null
  // se si può. Decide anche cosa è selezionabile per l'invio multiplo.
  emailBlocker: string | null
  // Email, condivisione o consegna a mano: lo stesso predicato del riquadro
  // in dashboard e del contatore del menu
  delivery: DeliveryState
  deliveryLabel: { text: string; tone: DeliveryTone }
}

// Registro ricevute di un anno solare (data di emissione), le più recenti
// prima. "Da consegnare" e la ricerca attraversano gli anni. L'elenco in
// ordine di numero per il commercialista è nell'export annuale.
export async function listReceipts(filters: ReceiptListFilters) {
  await requireAdmin()

  const from = new Date(Date.UTC(filters.year, 0, 1))
  const to = new Date(Date.UTC(filters.year + 1, 0, 1))
  const search = (filters.search ?? "").trim()
  const byName = nameSearchWhere(search)

  const yearWhere: Prisma.ReceiptWhereInput = {
    issueDate: { gte: from, lt: to },
  }

  const toDeliver = new Set(await receiptIdsToDeliver())

  // L'elenco mostra il nome di oggi, la ricevuta porta quello congelato: si
  // cerca in tutti e due. Il pagante non ha FK, si passa dagli id
  const matchingPayers = byName
    ? await prisma.parent.findMany({ where: byName, select: { id: true } })
    : []

  const where: Prisma.ReceiptWhereInput = {
    ...(byName
      ? {
          OR: [
            { receiptNumber: { contains: search, mode: "insensitive" } },
            { payment: { is: { athlete: byName } } },
            { payerId: { in: matchingPayers.map((p) => p.id) } },
            ...(["athleteName", "payerName"] as const).flatMap(
              (field) => frozenNameSearchWhere(field, search) ?? [],
            ),
          ],
        }
      : { OR: [yearWhere, { id: { in: [...toDeliver] } }] }),
  }

  const [items, validTotals, cancelledCount] = await Promise.all([
    prisma.receipt.findMany({
      where,
      ...receiptListItem,
      // Prima la data di emissione, poi il progressivo: col riavvio annuale
      // il progressivo non è più crescente lungo tutta la serie, e ordinarci
      // sopra metterebbe le ricevute di settembre prima di quelle di gennaio.
      // L'indice [issueDate, sequence] copre esattamente quest'ordine.
      orderBy: [
        { issueDate: "desc" },
        { sequence: "desc" },
        { createdAt: "desc" },
      ],
    }),
    prisma.receipt.aggregate({
      where: { ...yearWhere, status: ReceiptStatus.VALID },
      _count: { _all: true },
      _sum: { amountCents: true },
    }),
    prisma.receipt.count({
      where: { ...yearWhere, status: ReceiptStatus.CANCELLED },
    }),
  ])

  const payerIds = [
    ...new Set(items.flatMap((r) => (r.payerId ? [r.payerId] : []))),
  ]

  const [emailStates, deliveryStates, recipients, payers] = await Promise.all([
    getReceiptEmailStates(items.map((r) => r.id)),
    getDeliveryStates(items.map((r) => ({ id: r.id, status: r.status }))),
    getReceiptRecipients(items.map((r) => r.id)),
    // Niente FK su payerId (la ricevuta si conserva 10 anni, il genitore
    // può sparire): una query sola e quello che manca resta congelato
    payerIds.length === 0
      ? Promise.resolve([])
      : prisma.parent.findMany({
          where: { id: { in: payerIds } },
          select: { id: true, firstName: true, lastName: true },
        }),
  ])

  const payerById = new Map(payers.map((p) => [p.id, p]))

  const rows: ReceiptListRow[] = items.map((r) => {
    const delivery = deliveryStates[r.id]
    const payer = r.payerId ? payerById.get(r.payerId) : undefined
    return {
      ...r,
      athleteListName: listNameOrFrozen(r.payment?.athlete, r.athleteName),
      // Pagante: il genitore se c'è, l'allieva quando paga per sé
      // (payerId resta vuoto), altrimenti il nome congelato
      payerListName: listNameOrFrozen(
        payer ?? (r.payerId === null ? r.payment?.athlete : null),
        r.payerName,
      ),
      emailState: emailStates[r.id],
      recipient: recipients[r.id],
      emailBlocker: receiptEmailBlocker({
        status: r.status,
        recipientEmail: recipients[r.id].email,
      }),
      delivery,
      deliveryLabel: deliveryLabel(delivery),
    }
  })

  // Lo stato di consegna non è una colonna: si ricava da EmailLog e
  // AuditLog, quindi il filtro si applica qui. Le ricevute di un anno sono
  // poche centinaia.
  const inYear = byName
    ? rows
    : rows.filter((r) => r.issueDate >= from && r.issueDate < to)
  const byFilter: Record<ReceiptDeliveryFilter, ReceiptListRow[]> = {
    "da-consegnare": rows.filter((r) => toDeliver.has(r.id)),
    consegnate: inYear.filter(
      (r) => !r.delivery.cancelled && r.delivery.delivered,
    ),
    annullate: inYear.filter((r) => r.delivery.cancelled),
    tutte: inYear,
  }
  const counts: Record<ReceiptDeliveryFilter, number> = {
    "da-consegnare": byFilter["da-consegnare"].length,
    consegnate: byFilter.consegnate.length,
    annullate: byFilter.annullate.length,
    tutte: byFilter.tutte.length,
  }

  const list = byFilter[filters.stato ?? "da-consegnare"]
  const totalPages = Math.max(1, Math.ceil(list.length / RECEIPTS_PAGE_SIZE))
  const start = ((filters.page ?? 1) - 1) * RECEIPTS_PAGE_SIZE

  return {
    items: list.slice(start, start + RECEIPTS_PAGE_SIZE),
    totalCount: list.length,
    totalPages,
    counts,
    summary: {
      validCount: validTotals._count._all,
      validAmountCents: validTotals._sum.amountCents ?? 0,
      cancelledCount,
    },
  }
}

// Anni con ricevute emesse, più l'anno corrente (anche se ancora vuoto).
export async function listReceiptYears(): Promise<number[]> {
  await requireAdmin()

  const range = await prisma.receipt.aggregate({
    _min: { issueDate: true },
    _max: { issueDate: true },
  })
  const currentYear = todayInRome().getUTCFullYear()
  const first = range._min.issueDate?.getUTCFullYear() ?? currentYear
  const last = Math.max(range._max.issueDate?.getUTCFullYear() ?? currentYear, currentYear)

  const years: number[] = []
  for (let year = last; year >= first; year--) years.push(year)
  return years
}
