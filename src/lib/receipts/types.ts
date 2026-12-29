import type { FeeType, PaymentMethod, ReceiptStatus } from "@prisma/client"

import type { DeductionOutcome } from "@/lib/payments/traceability"

// Tipi condivisi client/server per emissione e consultazione ricevute.

export type ReceiptPayerSource =
  | "PAYMENT" // pagante indicato sul pagamento
  | "PRIMARY_PAYER" // genitore segnato "paga i contributi"
  | "GUARDIAN" // primo genitore collegato
  | "ATHLETE" // nessun genitore: allieva stessa

// Riga della causale di una ricevuta che copre più scadenze (dato congelato)
export type ReceiptLine = {
  description: string
  amountCents: number
  feeType: FeeType
}

export type IssuedReceiptInfo = {
  id: string
  receiptNumber: string
  issueDate: Date
  status: ReceiptStatus
  // Dati congelati sulla ricevuta all'emissione, non ricalcolati dal genitore
  // di oggi: servono a consegnarla subito (nome del file condiviso,
  // destinatario dell'email) senza rileggere il pagamento. Nullable per le
  // ricevute emesse prima che venissero congelati.
  athleteName: string | null
  payerName: string | null
  payerEmail: string | null
}

export type ReceiptIssuePreview = {
  paymentId: string
  athleteName: string
  amountCents: number
  feeType: FeeType
  paymentDate: Date
  paymentMethod: PaymentMethod
  // Se la ricevuta porterà la dicitura di detraibilità, e se no perché
  deduction: DeductionOutcome
  existing: IssuedReceiptInfo | null
  payer: {
    name: string
    fiscalCode: string | null
    address: string | null
    source: ReceiptPayerSource
  }
  // Righe della causale (pagamento su più scadenze); vuoto se causale singola
  lines: ReceiptLine[]
  // Motivo per cui l'emissione non è possibile (es. pagamento stornato)
  blocker: string | null
  // Dati mancanti o scelte automatiche da far notare prima di emettere
  warnings: string[]
}

export type IssueReceiptResult =
  | {
      ok: true
      receipt: IssuedReceiptInfo
      alreadyIssued: boolean
      // Emessa ma PDF non archiviato ora (Storage non raggiungibile): si
      // archivia alla prima apertura o dal cron notturno
      pdfDeferred?: boolean
    }
  | { ok: false; error: string }

// URL del PDF: stessa route per admin e genitori, con controlli diversi.
export function receiptPdfHref(receiptId: string): string {
  return `/ricevute/${receiptId}`
}

// Stesso documento, ma salvato nei Download invece di aprirsi nel
// visualizzatore. Una sola route: stessi controlli di accesso, cambia solo
// il Content-Disposition.
export function receiptPdfDownloadHref(receiptId: string): string {
  return `/ricevute/${receiptId}?download=1`
}

// Anteprima PDF prima dell'emissione: solo admin, numero previsto, filigrana
export function receiptPreviewPdfHref(paymentId: string): string {
  return `/ricevute/anteprima/${paymentId}`
}
