import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/prisma", () => ({ prisma: { receipt: { updateMany: vi.fn() } } }))
vi.mock("@/lib/supabase/storage-receipts", () => ({ supabaseReceiptStorage: {} }))
vi.mock("./receipt-document", () => ({
  loadReceiptForPdf: vi.fn(),
  renderReceiptPdf: async () => new Uint8Array([9]),
}))

import type { LoadedReceipt } from "./receipt-document"
import { readReceiptPdf, receiptPdfPath } from "./receipt-pdf-store"

const issueDate = new Date("2026-12-30T00:00:00.000Z")
const ricevuta = (id: string, pdfPath: string | null = null) =>
  ({ id, receiptNumber: "IAD/2026-27/045/S", issueDate, pdfPath }) as LoadedReceipt

// Un archivio in memoria, che come quello vero non sovrascrive
function archivio(files: Record<string, number>) {
  return {
    files,
    upload: async (path: string) => {
      if (path in files) return "exists" as const
      files[path] = 9
      return "created" as const
    },
    download: async (path: string) =>
      path in files ? new Uint8Array([files[path]]) : null,
  }
}
type Storage = Parameters<typeof readReceiptPdf>[1]

describe("nome del file della ricevuta", () => {
  it("comprende un pezzo dell'id: stesso numero, file diversi", () => {
    const a = receiptPdfPath(ricevuta("3f9a1c04-0000-4000-8000-000000000001"))
    const b = receiptPdfPath(ricevuta("77b2e5d1-0000-4000-8000-000000000002"))
    expect(a).toBe("2026/IAD-2026-27-045-S-3f9a1c04.pdf")
    expect(b).not.toBe(a)
  })

  it("un file con il nome vecchio si legge ancora, dal percorso salvato", async () => {
    const old = "2026/IAD-2026-27-045-S.pdf"
    const storage = archivio({ [old]: 1 })
    const result = await readReceiptPdf(
      ricevuta("3f9a1c04-0000-4000-8000-000000000001", old),
      storage as unknown as Storage,
    )
    expect(result).toEqual({ pdf: new Uint8Array([1]), source: "archive" })
  })

  it("una ricevuta nuova non prende il file di un'altra con lo stesso numero", async () => {
    const storage = archivio({ "2026/IAD-2026-27-045-S.pdf": 1 })
    const result = await readReceiptPdf(
      ricevuta("77b2e5d1-0000-4000-8000-000000000002"),
      storage as unknown as Storage,
    )
    expect(result.pdf).toEqual(new Uint8Array([9]))
    expect(storage.files["2026/IAD-2026-27-045-S.pdf"]).toBe(1)
  })
})
