import { renderToBuffer } from "@react-pdf/renderer"
import { extractText, getDocumentProxy } from "unpdf"
import { describe, expect, it } from "vitest"

import { ReceiptPdf, type ReceiptBrand, type ReceiptData } from "./receipt"

// Il PDF vero, letto come testo: anteprima ed emissione usano entrambe
// questo componente.

const giorno = (iso: string) => new Date(`${iso}T00:00:00.000Z`)

const brand: ReceiptBrand = {
  asdName: "A.S.D. Prova",
  asdFiscalCode: "00000000000",
  asdVatNumber: null,
  asdEmail: "prova@example.com",
  asdPhone: null,
  asdIban: null,
  addressStreet: null,
  addressZip: null,
  addressCity: null,
  addressProvince: null,
  asdAddress: null,
  logoUrl: null,
}

async function testo(data: Partial<ReceiptData>): Promise<string> {
  const receipt: ReceiptData = {
    receiptNumber: "IAD/2027/001",
    issueDate: giorno("2027-01-05"),
    payerName: "Pagante Di Prova",
    payerFiscalCode: null,
    athleteName: "Allieva Di Prova",
    athleteFiscalCode: null,
    athleteAddress: null,
    athleteDateOfBirth: giorno("2012-06-15"),
    feeType: "MONTHLY",
    description: null,
    lines: null,
    amountCents: 4000,
    method: "POS",
    paymentMethods: ["POS"],
    paymentDate: giorno("2026-12-30"),
    receiptFooter: null,
    ...data,
  }
  const pdf = await renderToBuffer(ReceiptPdf({ receipt, brand }))
  const { text } = await extractText(
    await getDocumentProxy(new Uint8Array(pdf)),
    { mergePages: true },
  )
  return text.toLowerCase()
}

describe("nomi con lettere straniere", () => {
  it("escono interi, in tondo e in grassetto", async () => {
    const nome = "Ștefan Wałęsa Noël Hoxhaj-Çela Đorđe Žižek Lupuțiu"
    const text = await testo({ payerName: nome, athleteName: `Allieva ${nome}` })
    // Il testo è letto dal PDF: con Helvetica uscivano altri segni
    for (const parola of nome.toLowerCase().split(" ")) {
      expect(text).toContain(parola)
    }
    for (const lettera of "șțłëçđž") expect(text).toContain(lettera)
  })
})

describe("dicitura di detraibilità sul PDF", () => {
  it("minorenne con pagamento tracciabile: c'è", async () => {
    expect(await testo({})).toContain("detraibile")
  })

  it("adulta con pagamento tracciabile: nessun cenno alla detrazione", async () => {
    const text = await testo({ athleteDateOfBirth: giorno("1980-06-15") })
    expect(text).not.toContain("detraibil")
    expect(text).toContain("metodo di pagamento")
  })

  it("minorenne in contanti: nessun cenno, come prima", async () => {
    const text = await testo({ method: "CASH", paymentMethods: ["CASH"] })
    expect(text).not.toContain("detraibil")
  })
})
