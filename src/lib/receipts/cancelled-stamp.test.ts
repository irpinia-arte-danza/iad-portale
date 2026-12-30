import { PDFDocument } from "pdf-lib"
import { extractText, getDocumentProxy } from "unpdf"
import { describe, expect, it, vi } from "vitest"

vi.mock("server-only", () => ({}))

import { stampCancelledReceipt, stampReceiptPreview } from "./cancelled-stamp"

const A4: [number, number] = [595.28, 841.89]

async function blank(pages: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  for (let i = 0; i < pages; i++) doc.addPage(A4)
  return doc.save()
}

async function pagesText(pdf: Uint8Array): Promise<string[]> {
  const { text } = await extractText(await getDocumentProxy(pdf), {
    mergePages: false,
  })
  return text
}

const cancel = (reason: string | null, pages = 1) =>
  blank(pages).then((pdf) =>
    stampCancelledReceipt(pdf, {
      cancelledAt: new Date("2026-12-30T10:00:00Z"),
      reason,
    }),
  )

describe("timbro sopra la ricevuta", () => {
  it("il motivo con lettere straniere esce intero", async () => {
    const [text] = await pagesText(await cancel("Errore: Ștefan Wałęsa, Đorđe Žižek, Noël Çela"))
    expect(text).toContain("Ștefan Wałęsa, Đorđe Žižek, Noël Çela")
    expect(text).not.toContain("?")
    expect(text).toContain("ANNULLATA")
    expect(text).toContain("30/12/2026")
  })

  it("lettere con l'accento staccato (NFD): le ricompone", async () => {
    const [text] = await pagesText(await cancel("Ștefan".normalize("NFD")))
    expect(text).toContain("Ștefan")
  })

  it("su ogni pagina, e il numero di pagine non cambia", async () => {
    const text = await pagesText(await cancel("Doppio incasso", 2))
    expect(text).toHaveLength(2)
    for (const page of text) expect(page).toContain("Doppio incasso")
  })

  it("motivo lunghissimo o con emoji: una riga, non si rompe", async () => {
    const text = await pagesText(await cancel(`Errore 🙂\n${"parola ".repeat(200)}`))
    expect(text).toHaveLength(1)
    expect(text[0]).toContain("Motivo: Errore")
    expect(text[0].length).toBeLessThan(500)
  })

  it("anteprima", async () => {
    const [text] = await pagesText(
      await stampReceiptPreview(await blank(1), { receiptNumber: "IAD/2026/300" }),
    )
    expect(text).toContain("ANTEPRIMA")
    expect(text).toContain("IAD/2026/300")
  })
})
