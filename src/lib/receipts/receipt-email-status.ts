import "server-only"

import { EmailStatus } from "@prisma/client"

import {
  EMAIL_FAILURE_REASONS,
  emailFailureReason,
} from "@/lib/email/failure-reason"
import { prisma } from "@/lib/prisma"

import {
  NEVER_SENT,
  RECEIPT_EMAIL_TEMPLATE_SLUG,
  type ReceiptEmailState,
} from "./receipt-email"

// ─────────────────────────────────────────────────────────────────────────
// Stato dell'invio ricavato da EmailLog, senza campi nuovi su receipts —
// stesso schema dello stato accesso dei genitori (access-status.ts).
//
// Conta solo gli invii che possono essere arrivati: FAILED non è mai partita,
// BOUNCED è tornata indietro. L'ultima tornata indietro si dice a parte.
// ─────────────────────────────────────────────────────────────────────────

export async function getReceiptEmailStates(
  receiptIds: string[],
): Promise<Record<string, ReceiptEmailState>> {
  if (receiptIds.length === 0) return {}

  const logs = await prisma.emailLog.findMany({
    where: {
      receiptId: { in: receiptIds },
      templateSlug: RECEIPT_EMAIL_TEMPLATE_SLUG,
      status: { not: EmailStatus.FAILED },
    },
    select: {
      receiptId: true,
      recipientEmail: true,
      sentAt: true,
      status: true,
      bouncedAt: true,
      errorMessage: true,
    },
    orderBy: { sentAt: "desc" },
  })

  const states: Record<string, ReceiptEmailState> = {}
  for (const log of logs) {
    if (!log.receiptId) continue
    // Il primo che si incontra è il più recente (ordine per sentAt desc)
    const current = states[log.receiptId]
    if (log.status === EmailStatus.BOUNCED) {
      states[log.receiptId] ??= {
        ...NEVER_SENT,
        bounced: {
          at: log.bouncedAt ?? log.sentAt,
          recipient: log.recipientEmail,
          reason:
            emailFailureReason(log.status, log.errorMessage) ??
            EMAIL_FAILURE_REASONS.OTHER,
        },
      }
      continue
    }
    if (current?.lastSentAt) {
      states[log.receiptId] = { ...current, sendCount: current.sendCount + 1 }
      continue
    }
    states[log.receiptId] = {
      bounced: current?.bounced ?? null,
      lastSentAt: log.sentAt,
      lastRecipient: log.recipientEmail,
      sendCount: 1,
    }
  }

  for (const id of receiptIds) {
    if (!states[id]) states[id] = NEVER_SENT
  }
  return states
}

export async function getReceiptEmailState(
  receiptId: string,
): Promise<ReceiptEmailState> {
  const states = await getReceiptEmailStates([receiptId])
  return states[receiptId] ?? NEVER_SENT
}

// Storico completo degli invii di una ricevuta, per il dettaglio: la
// ripetizione è permessa e deve restare visibile, tentativi falliti compresi.
export async function getReceiptEmailHistory(receiptId: string) {
  return prisma.emailLog.findMany({
    where: { receiptId },
    select: {
      id: true,
      sentAt: true,
      recipientEmail: true,
      status: true,
      errorMessage: true,
      sentByUser: { select: { firstName: true, lastName: true } },
    },
    orderBy: { sentAt: "desc" },
  })
}
