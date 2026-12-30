import { describe, expect, it } from "vitest"
import * as XLSX from "xlsx"

import { escapeCell } from "./csv"
import { buildXlsxBuffer } from "./excel"

const read = (rows: unknown[][], preamble?: unknown[][]) =>
  XLSX.read(
    buildXlsxBuffer([{ name: "Foglio", headers: ["Causale", "Importo"], rows, preamble }]),
    { cellNF: true, cellFormula: true },
  ).Sheets.Foglio

describe("xlsx: un testo che sembra una formula", () => {
  it.each(["-Acconto body", "+39 333", "=HYPERLINK(\"x\")", "@cmd"])(
    "«%s» resta testo, senza apostrofo",
    (text) => {
      const cell = read([[text, 35]]).A2
      expect(cell).toMatchObject({ t: "s", v: text, z: "@" })
      expect(cell.f).toBeUndefined()
    },
  )

  it("gli importi restano numeri, anche negativi", () => {
    const sheet = read([["Body", -35.5]])
    expect(sheet.B2).toMatchObject({ t: "n", v: -35.5 })
  })

  it("le righe sopra le intestazioni", () => {
    const sheet = read([["Body", 35]], [["Entrate", 100], []])
    expect(sheet.B1.v).toBe(100)
    expect(sheet.A3.v).toBe("Causale")
    expect(sheet.A4.v).toBe("Body")
  })
})

describe("csv: l'apostrofo resta, il tipo di cella non c'è", () => {
  it("testo sì, importi no", () => {
    expect(escapeCell("-Acconto body")).toBe("'-Acconto body")
    expect(escapeCell("=1+1")).toBe("'=1+1")
    expect(escapeCell("-35,00")).toBe("-35,00")
    expect(escapeCell("Maria Rossi")).toBe("Maria Rossi")
    expect(escapeCell(null)).toBe("")
  })
})
