import "server-only"

import { EmailStatus } from "@prisma/client"

import { prisma } from "@/lib/prisma"

import { RECEIPT_EMAIL_TEMPLATE_SLUG, recipientEmail } from "./receipt-email"

// ─────────────────────────────────────────────────────────────────────────
// A chi si manda una ricevuta già emessa, letto dal database. La regola è in
// recipientEmail (receipt-email.ts); qui si trovano gli indirizzi.
// ─────────────────────────────────────────────────────────────────────────

export type ReceiptRecipient = {
  // null = nessun indirizzo: si consegna a mano o si aggiunge l'email
  email: string | null
  // Dove si scrive o si corregge l'email del pagante; null se la scheda non
  // c'è più
  profileHref: string | null
}

const NO_RECIPIENT: ReceiptRecipient = { email: null, profileHref: null }

export async function getReceiptRecipients(
  receiptIds: string[],
): Promise<Record<string, ReceiptRecipient>> {
  if (receiptIds.length === 0) return {}

  const [receipts, bounces] = await Promise.all([
    prisma.receipt.findMany({
      where: { id: { in: receiptIds } },
      select: {
        id: true,
        payerId: true,
        payerName: true,
        payerEmail: true,
        athleteName: true,
        payment: {
          select: {
            athlete: { select: { id: true, email: true, deletedAt: true } },
          },
        },
      },
    }),
    prisma.emailLog.findMany({
      where: {
        receiptId: { in: receiptIds },
        templateSlug: RECEIPT_EMAIL_TEMPLATE_SLUG,
        status: EmailStatus.BOUNCED,
      },
      select: { receiptId: true, recipientEmail: true },
    }),
  ])

  // Niente FK su payerId: la ricevuta dura più della scheda del genitore
  const payerIds = [...new Set(receipts.flatMap((r) => r.payerId ?? []))]
  const parents =
    payerIds.length === 0
      ? []
      : await prisma.parent.findMany({
          where: { id: { in: payerIds }, deletedAt: null },
          select: { id: true, email: true },
        })
  const parentById = new Map(parents.map((p) => [p.id, p]))

  const recipients: Record<string, ReceiptRecipient> = {}
  for (const r of receipts) {
    const parent = r.payerId ? parentById.get(r.payerId) : undefined
    // Senza payerId il pagante è l'allieva solo se i nomi congelati lo dicono:
    // nelle ricevute più vecchie il genitore può non essere stato riconosciuto
    const athlete =
      r.payerId === null &&
      r.payerName !== null &&
      r.payerName === r.athleteName &&
      r.payment?.athlete.deletedAt === null
        ? r.payment.athlete
        : undefined

    recipients[r.id] = {
      email: recipientEmail({
        frozen: r.payerEmail,
        current: parent?.email ?? athlete?.email ?? null,
        bounced: bounces
          .filter((b) => b.receiptId === r.id)
          .map((b) => b.recipientEmail),
      }),
      profileHref: parent
        ? `/admin/parents/${parent.id}?modifica=1`
        : athlete
          ? `/admin/athletes/${athlete.id}?tab=anagrafica`
          : null,
    }
  }
  return recipients
}

export async function getReceiptRecipient(
  receiptId: string,
): Promise<ReceiptRecipient> {
  const recipients = await getReceiptRecipients([receiptId])
  return recipients[receiptId] ?? NO_RECIPIENT
}
