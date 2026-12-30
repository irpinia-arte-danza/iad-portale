import "server-only"

import { renderToBuffer } from "@react-pdf/renderer"
import type { FeeType, Prisma } from "@prisma/client"

import {
  ReceiptPdf,
  type ReceiptBrand,
  type ReceiptData,
} from "@/lib/pdf/components/receipt"
import { prisma } from "@/lib/prisma"
import { FEE_TYPE_LABELS } from "@/lib/schemas/payment"

import { receiptPdfFileName as buildReceiptPdfFileName } from "./pdf-file-name"

import type { ReceiptLine } from "./types"
import { logError } from "@/lib/logging/log-error"

// Caricamento e rendering del PDF di una ricevuta già emessa. Il rendering
// produce il file da archiviare (receipt-pdf-store.ts): chi apre la ricevuta
// riceve il file archiviato, non un PDF rigenerato. Nessuna emissione qui: il
// numero nasce solo in issue-receipt.ts.

export type ReceiptRenderErrorCode = "NO_PAYMENT" | "NO_BRAND"

// Errori di dati noti (non transitori), distinti dagli errori del renderer.
export class ReceiptRenderError extends Error {
  readonly code: ReceiptRenderErrorCode

  constructor(code: ReceiptRenderErrorCode, message: string) {
    super(message)
    this.name = "ReceiptRenderError"
    this.code = code
  }
}

export async function loadReceiptForPdf(receiptId: string) {
  return prisma.receipt.findUnique({
    where: { id: receiptId },
    select: {
      id: true,
      receiptNumber: true,
      issueDate: true,
      status: true,
      cancelledAt: true,
      cancelReason: true,
      pdfPath: true,
      payerName: true,
      payerFiscalCode: true,
      // payer_address resta congelato sulla riga ma non compare più sul PDF:
      // della persona che paga la ricevuta riporta nome e codice fiscale
      // Destinatario congelato: serve all'invio per email, non al PDF
      payerId: true,
      payerEmail: true,
      athleteName: true,
      athleteFiscalCode: true,
      athleteAddress: true,
      description: true,
      amountCents: true,
      lines: true,
      payment: {
        select: {
          athleteId: true,
          feeType: true,
          method: true,
          paymentDate: true,
          amountCents: true,
          // Nel Cestino: la route risponde 410 come per le annullate
          deletedAt: true,
          athlete: {
            select: {
              firstName: true,
              lastName: true,
              fiscalCode: true,
              // Decide la dicitura di detraibilità, non si stampa
              dateOfBirth: true,
              deletedAt: true,
            },
          },
        },
      },
    },
  })
}

export type LoadedReceipt = NonNullable<
  Awaited<ReturnType<typeof loadReceiptForPdf>>
>

function athleteNameOf(receipt: LoadedReceipt): string {
  if (receipt.athleteName) return receipt.athleteName
  const athlete = receipt.payment?.athlete
  return athlete ? `${athlete.firstName} ${athlete.lastName}`.trim() : ""
}

// Righe congelate all'emissione (JSON): se non hanno la forma attesa si torna
// alla causale singola invece di rompere il PDF
export function parseReceiptLines(value: Prisma.JsonValue | null): ReceiptLine[] | null {
  if (!Array.isArray(value)) return null
  const lines: ReceiptLine[] = []
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null
    const { description, amountCents, feeType } = item
    if (
      typeof description !== "string" ||
      typeof amountCents !== "number" ||
      typeof feeType !== "string" ||
      !(feeType in FEE_TYPE_LABELS)
    ) {
      return null
    }
    lines.push({ description, amountCents, feeType: feeType as FeeType })
  }
  return lines.length >= 2 ? lines : null
}

// Rendering dai dati del documento, con dati dell'associazione e piè di pagina
// dalle impostazioni. Usato dalla ricevuta emessa e dall'anteprima, così i due
// PDF sono lo stesso documento. Lancia ReceiptRenderError (NO_BRAND) per dati
// mancanti, oppure l'errore del renderer.
export async function renderReceiptPdfFromData(
  data: Omit<ReceiptData, "receiptFooter">,
  logContext: Record<string, string>,
): Promise<Buffer> {
  const [brand, settings] = await Promise.all([
    prisma.brandSettings.findUnique({
      where: { id: 1 },
      select: {
        asdName: true,
        asdFiscalCode: true,
        asdVatNumber: true,
        asdEmail: true,
        asdPhone: true,
        asdIban: true,
        addressStreet: true,
        addressZip: true,
        addressCity: true,
        addressProvince: true,
        asdAddress: true,
        logoUrl: true,
      },
    }),
    prisma.receiptSettings.findUnique({
      where: { id: 1 },
      select: { receiptFooter: true },
    }),
  ])
  if (!brand) {
    throw new ReceiptRenderError("NO_BRAND", "BrandSettings row (id 1) missing")
  }

  const receipt: ReceiptData = {
    ...data,
    receiptFooter: settings?.receiptFooter ?? null,
  }
  const brandData: ReceiptBrand = brand

  try {
    return await renderToBuffer(ReceiptPdf({ receipt, brand: brandData }))
  } catch (error) {
    if (!brandData.logoUrl) throw error
    // Il logo (immagine remota, formato caricato dall'admin) non deve impedire
    // la consegna della ricevuta: si ritenta con il marchio testuale, e la
    // causa resta nei log per sistemare il logo.
    logError(
      "[receipt pdf] render with logo failed, retrying without logo",
      error,
      logContext,
    )
    return renderToBuffer(
      ReceiptPdf({ receipt, brand: { ...brandData, logoUrl: null } }),
    )
  }
}

// PDF "come emesso": anche per una ricevuta già annullata il documento non
// riporta l'annullamento, che si aggiunge in lettura (cancelled-stamp.ts).
// Lancia ReceiptRenderError per dati mancanti, oppure l'errore del renderer.
export async function renderReceiptPdf(receipt: LoadedReceipt): Promise<Buffer> {
  const payment = receipt.payment
  if (!payment) {
    throw new ReceiptRenderError(
      "NO_PAYMENT",
      `Receipt ${receipt.id} is not linked to a payment`,
    )
  }

  return renderReceiptPdfFromData(
    {
      receiptNumber: receipt.receiptNumber,
      issueDate: receipt.issueDate,
      payerName: receipt.payerName ?? athleteNameOf(receipt),
      payerFiscalCode: receipt.payerFiscalCode,
      athleteName: athleteNameOf(receipt),
      athleteFiscalCode:
        receipt.athleteFiscalCode ?? payment.athlete.fiscalCode ?? null,
      // Solo dal congelato: su una ricevuta emessa prima di questo campo
      // resta vuoto, e il documento non inventa dati che non aveva
      athleteAddress: receipt.athleteAddress,
      athleteDateOfBirth: payment.athlete.dateOfBirth,
      feeType: payment.feeType,
      description: receipt.description,
      lines: parseReceiptLines(receipt.lines),
      amountCents: receipt.amountCents ?? payment.amountCents,
      method: payment.method,
      // Una ricevuta copre un solo pagamento (payment_id unico)
      paymentMethods: [payment.method],
      paymentDate: payment.paymentDate,
    },
    { receiptId: receipt.id },
  )
}

// Nome del file: la regola vive in pdf-file-name.ts, pura, perché la usa
// anche il client per il file passato a navigator.share().
export function receiptPdfFileName(receipt: LoadedReceipt): {
  ascii: string
  utf8: string
} {
  return buildReceiptPdfFileName({
    receiptNumber: receipt.receiptNumber,
    athleteName: athleteNameOf(receipt),
  })
}
