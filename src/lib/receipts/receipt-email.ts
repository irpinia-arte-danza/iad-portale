import type { ReceiptStatus } from "@prisma/client"

// ─────────────────────────────────────────────────────────────────────────
// Regole di invio della ricevuta per email. Funzioni pure: le usano la
// action sul server, l'elenco per decidere cosa è selezionabile e i test.
//
// Il destinatario è SOLO il pagante congelato sulla ricevuta, mai una persona
// ricavata al momento dal pagamento: fra l'emissione e l'invio i genitori
// collegati possono cambiare, e con genitori separati manderebbe a uno i dati
// fiscali dell'altro. Vedi recipientEmail.
// ─────────────────────────────────────────────────────────────────────────

/**
 * L'indirizzo a cui mandare una ricevuta già emessa.
 *
 * Vale quello congelato all'emissione. Quello che la STESSA persona ha oggi
 * in anagrafica si usa solo quando il congelato non serve: non c'era, oppure
 * l'email mandata lì è tornata indietro. Il documento non cambia: l'email del
 * pagante non è stampata sul PDF.
 */
export function recipientEmail(input: {
  frozen: string | null
  current: string | null
  // Indirizzi da cui questa ricevuta è tornata indietro
  bounced: string[]
}): string | null {
  const frozen = input.frozen?.trim() || null
  const current = input.current?.trim() || null
  if (!frozen) return current
  const rejected = input.bounced.some(
    (address) => address.trim().toLowerCase() === frozen.toLowerCase(),
  )
  return rejected && current ? current : frozen
}

export type ReceiptForEmail = {
  status: ReceiptStatus
  // Da recipientEmail, non il solo indirizzo congelato
  recipientEmail: string | null
}

export type ReceiptEmailBlockKind = "CANCELLED" | "NO_EMAIL"

export function receiptEmailBlockKind(
  receipt: ReceiptForEmail,
): ReceiptEmailBlockKind | null {
  if (receipt.status === "CANCELLED") return "CANCELLED"
  const email = receipt.recipientEmail?.trim()
  if (!email) return "NO_EMAIL"
  return null
}

export function receiptEmailBlockMessage(kind: ReceiptEmailBlockKind): string {
  if (kind === "CANCELLED") {
    return "La ricevuta è annullata: non si invia un documento che non è più valido."
  }
  return "Il pagante non ha un'email: aggiungila alla sua scheda e potrai inviare la ricevuta, oppure consegnala a mano. Il documento non cambia."
}

// Motivo per cui non si può inviare, già in italiano; null se si può
export function receiptEmailBlocker(receipt: ReceiptForEmail): string | null {
  const kind = receiptEmailBlockKind(receipt)
  return kind ? receiptEmailBlockMessage(kind) : null
}

export function canSendReceiptEmail(receipt: ReceiptForEmail): boolean {
  return receiptEmailBlockKind(receipt) === null
}

// Stato dell'invio ricavato da EmailLog (nessun campo su receipts)
export type ReceiptEmailState = {
  lastSentAt: Date | null
  lastRecipient: string | null
  sendCount: number
  // L'ultimo invio è tornato indietro; null se è arrivato o se non c'è
  bounced: { at: Date; recipient: string; reason: string } | null
}

export const NEVER_SENT: ReceiptEmailState = {
  lastSentAt: null,
  lastRecipient: null,
  sendCount: 0,
  bounced: null,
}

export function wasSent(state: ReceiptEmailState): boolean {
  return state.lastSentAt !== null
}

// Etichetta del bottone: la ripetizione è permessa, ma deve dirsi
export function sendButtonLabel(state: ReceiptEmailState): string {
  return wasSent(state) || state.bounced ? "Invia di nuovo" : "Invia per email"
}

export { RECEIPT_EMAIL_TEMPLATE_SLUG } from "@/lib/resend/template-usage"

// Limite Resend: 40 MB per email dopo la codifica base64, che gonfia il file
// di circa un terzo. Una ricevuta pesa ~5 KB, quindi il caso non si presenta;
// se un giorno si presentasse, meglio un messaggio chiaro dell'errore del
// provider a metà invio.
export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024

export function attachmentTooLarge(bytes: number): boolean {
  return bytes > MAX_ATTACHMENT_BYTES
}
