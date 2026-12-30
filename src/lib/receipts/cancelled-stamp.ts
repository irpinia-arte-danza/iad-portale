import "server-only"

import { renderToBuffer } from "@react-pdf/renderer"
import { PDFDocument } from "pdf-lib"

import { ReceiptStamp } from "@/lib/pdf/components/receipt-stamp"
import { pdfColors } from "@/lib/pdf/styles"

// Timbri aggiunti al volo sopra un PDF di ricevuta, su ogni pagina: filigrana
// diagonale e una fascia nel margine alto (vuoto nel layout: paddingTop 36pt).
// Nessun riquadro pieno: il contenuto originale resta leggibile. Il risultato
// non si salva mai.
// - ricevuta annullata: il PDF archiviato resta quello consegnato, per
//   mostrarla all'admin si aggiunge "ANNULLATA" con data e motivo
// - anteprima prima dell'emissione: "ANTEPRIMA", perché non si stampi né si
//   consegni al posto della ricevuta

export type ReceiptCancellation = {
  cancelledAt: Date
  reason: string | null
}

const PREVIEW = "#334155" // slate-700

// Timestamp (non colonna @db.Date): giorno di Roma
function formatDateRome(date: Date): string {
  return new Intl.DateTimeFormat("it-IT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Europe/Rome",
  }).format(date)
}

// Una riga sola, con gli accenti composti: «ș» scritta come s + virgoletta
// cercherebbe un segno che il font non ha
function oneLine(text: string): string {
  return text.normalize("NFC").replace(/\s+/g, " ").trim()
}

async function stampPages(
  pdf: Uint8Array,
  stamp: {
    watermark: string
    headline: string
    detail: string | null
    color: string
  },
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdf)
  const [first] = doc.getPages()

  // Le pagine di una ricevuta sono tutte uguali (A4): un timbro vale per tutte
  const overlay = await renderToBuffer(
    ReceiptStamp({
      ...stamp,
      headline: oneLine(stamp.headline),
      detail: stamp.detail ? oneLine(stamp.detail) : null,
      size: first.getSize(),
    }),
  )
  const [embedded] = await doc.embedPdf(overlay)
  for (const page of doc.getPages()) page.drawPage(embedded)

  return doc.save()
}

export async function stampCancelledReceipt(
  pdf: Uint8Array,
  cancellation: ReceiptCancellation,
): Promise<Uint8Array> {
  return stampPages(pdf, {
    watermark: "ANNULLATA",
    headline: `RICEVUTA ANNULLATA — NON VALIDA · annullata il ${formatDateRome(cancellation.cancelledAt)} a seguito dello storno del pagamento`,
    detail: cancellation.reason ? `Motivo: ${cancellation.reason}` : null,
    color: pdfColors.danger,
  })
}

export async function stampReceiptPreview(
  pdf: Uint8Array,
  preview: { receiptNumber: string },
): Promise<Uint8Array> {
  return stampPages(pdf, {
    watermark: "ANTEPRIMA",
    headline: "ANTEPRIMA — NON È UNA RICEVUTA: non stampare né consegnare",
    detail: `Il numero ${preview.receiptNumber} è quello previsto: viene assegnato solo con «Emetti ricevuta».`,
    color: PREVIEW,
  })
}
