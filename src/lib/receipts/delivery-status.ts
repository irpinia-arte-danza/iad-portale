import "server-only"

import { AuditAction, EmailStatus, ReceiptStatus } from "@prisma/client"

import { prisma } from "@/lib/prisma"

import { deliveryState, isToDeliver, type DeliveryState } from "./delivery"
import { RECEIPT_EMAIL_TEMPLATE_SLUG } from "./receipt-email"

// ─────────────────────────────────────────────────────────────────────────
// Lo stato di consegna letto dalle tre fonti, senza campi nuovi su receipts:
// EmailLog per gli invii, AuditLog per le condivisioni e per le consegne a
// mano. Stesso principio dello stato di invio (receipt-email-status.ts).
// ─────────────────────────────────────────────────────────────────────────

const DELIVERY_ACTIONS = [
  AuditAction.RECEIPT_SHARED,
  AuditAction.RECEIPT_DELIVERED_BY_HAND,
]

// Un'email non partita o tornata indietro non consegna niente. Una sola
// definizione per lo stato della riga e per il contatore.
const NOT_ARRIVED: EmailStatus[] = [EmailStatus.FAILED, EmailStatus.BOUNCED]

type Traces = {
  email: Map<string, Date>
  bounced: Set<string>
  share: Map<string, Date>
  hand: Map<string, Date>
}

async function loadTraces(receiptIds: string[]): Promise<Traces> {
  const empty: Traces = {
    email: new Map(),
    bounced: new Set(),
    share: new Map(),
    hand: new Map(),
  }
  if (receiptIds.length === 0) return empty

  const [emails, audits] = await Promise.all([
    prisma.emailLog.findMany({
      where: {
        receiptId: { in: receiptIds },
        templateSlug: RECEIPT_EMAIL_TEMPLATE_SLUG,
        status: { not: EmailStatus.FAILED },
      },
      select: { receiptId: true, sentAt: true, status: true },
      orderBy: { sentAt: "desc" },
    }),
    prisma.auditLog.findMany({
      where: {
        action: { in: DELIVERY_ACTIONS },
        entityType: "Receipt",
        entityId: { in: receiptIds },
      },
      select: { entityId: true, action: true, createdAt: true },
      orderBy: { createdAt: "desc" },
    }),
  ])

  const traces = empty
  for (const log of emails) {
    if (!log.receiptId) continue
    if (NOT_ARRIVED.includes(log.status)) {
      traces.bounced.add(log.receiptId)
      continue
    }
    if (traces.email.has(log.receiptId)) continue
    traces.email.set(log.receiptId, log.sentAt)
  }
  for (const row of audits) {
    if (!row.entityId) continue
    const target =
      row.action === AuditAction.RECEIPT_SHARED ? traces.share : traces.hand
    if (target.has(row.entityId)) continue
    target.set(row.entityId, row.createdAt)
  }
  return traces
}

export async function getDeliveryStates(
  receipts: { id: string; status: ReceiptStatus }[],
): Promise<Record<string, DeliveryState>> {
  const traces = await loadTraces(receipts.map((r) => r.id))

  const states: Record<string, DeliveryState> = {}
  for (const receipt of receipts) {
    states[receipt.id] = deliveryState({
      status: receipt.status,
      emailSentAt: traces.email.get(receipt.id) ?? null,
      sharedAt: traces.share.get(receipt.id) ?? null,
      handDeliveredAt: traces.hand.get(receipt.id) ?? null,
      emailBounced: traces.bounced.has(receipt.id),
    })
  }
  return states
}

export async function getDeliveryState(
  receipt: { id: string; status: ReceiptStatus },
): Promise<DeliveryState> {
  const states = await getDeliveryStates([receipt])
  return states[receipt.id]
}

/**
 * Le ricevute che aspettano di arrivare alla famiglia, di qualunque anno: il
 * 1° gennaio quelle di dicembre non consegnate restano da consegnare.
 *
 * È l'unico predicato di "Da consegnare": l'elenco mostra questi id, e chip,
 * riquadro della dashboard e contatore del menu ne contano la lunghezza.
 * Tre query che leggono solo identificatori, non le ricevute intere.
 */
export async function receiptIdsToDeliver(): Promise<string[]> {
  const where = { status: { not: ReceiptStatus.CANCELLED } }

  const receipts = await prisma.receipt.findMany({
    where,
    select: { id: true },
  })
  if (receipts.length === 0) return []

  const ids = receipts.map((r) => r.id)
  const [emailed, audited] = await Promise.all([
    prisma.emailLog.findMany({
      where: {
        receiptId: { in: ids },
        templateSlug: RECEIPT_EMAIL_TEMPLATE_SLUG,
        status: { notIn: NOT_ARRIVED },
      },
      select: { receiptId: true },
      distinct: ["receiptId"],
    }),
    prisma.auditLog.findMany({
      where: {
        action: { in: DELIVERY_ACTIONS },
        entityType: "Receipt",
        entityId: { in: ids },
      },
      select: { entityId: true },
      distinct: ["entityId"],
    }),
  ])

  const delivered = new Set<string>()
  for (const row of emailed) if (row.receiptId) delivered.add(row.receiptId)
  for (const row of audited) if (row.entityId) delivered.add(row.entityId)

  return ids.filter((id) => !delivered.has(id))
}

export async function countReceiptsToDeliver(): Promise<number> {
  return (await receiptIdsToDeliver()).length
}

// Comodo per i test e per chi ha già gli stati in mano
export { isToDeliver }
