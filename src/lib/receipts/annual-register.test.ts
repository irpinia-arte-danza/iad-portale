import { describe, expect, it, vi } from "vitest"
import * as XLSX from "xlsx"

vi.mock("@/lib/prisma", () => ({ prisma: {} }))
vi.mock("@/lib/auth/require-admin", () => ({ requireAdmin: async () => ({}) }))

import { buildXlsxBuffer } from "@/lib/utils/excel"

import { buildReceiptsSheet, type RegisterReceipt } from "./annual-register"
import { unexplained, type Reconciliation } from "./reconciliation"

const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`)
const none = { count: 0, cents: 0 }

const receipt = (n: number, over: Partial<RegisterReceipt> = {}): RegisterReceipt => ({
  receiptNumber: `IAD/2026/${n}`,
  issueDate: d("2026-12-05"),
  status: "VALID",
  payerName: "Anna Prova",
  payerFiscalCode: "PRVNNA80A41A509X",
  athleteName: "Lia Prova",
  description: "Contributo mensile di dicembre 2026",
  lines: null,
  amountCents: 4050,
  payment: {
    method: "POS",
    paymentDate: d("2026-12-04"),
    athlete: { dateOfBirth: d("2015-03-01") },
  },
  ...over,
})

const parts = (over = {}) => ({
  income: { count: 3, cents: 11050 },
  receipts: { count: 2, cents: 8050 },
  missing: { count: 1, cents: 3000 },
  receiptedElsewhere: none,
  forOtherYears: none,
  ...over,
})
const quadratura = (over = {}): Reconciliation => ({
  year: 2026,
  ...parts(over),
  unexplainedCents: unexplained(parts(over)),
})

const rowsOf = (receipts: RegisterReceipt[], q = quadratura()) => {
  const sheet = XLSX.read(buildXlsxBuffer([buildReceiptsSheet(receipts, q)])).Sheets.Ricevute
  return XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1 })
}

describe("quadratura", () => {
  it("entrate − ricevute = senza ricevuta", () => {
    expect(quadratura().unexplainedCents).toBe(0)
    expect(quadratura({ missing: none }).unexplainedCents).toBe(3000)
  })

  it("a cavallo d'anno le due righe spiegano la differenza", () => {
    const q = quadratura({
      // 30/12 incassati 50 €, ricevuta il 4 gennaio; a gennaio 2026 una
      // ricevuta da 20 € per un pagamento di dicembre 2025
      income: { count: 4, cents: 16050 },
      receipts: { count: 3, cents: 10050 },
      receiptedElsewhere: { count: 1, cents: 5000 },
      forOtherYears: { count: 1, cents: 2000 },
    })
    expect(q.unexplainedCents).toBe(0)
    const labels = rowsOf([], q).map((r) => r[0])
    expect(labels).toContain("Pagamenti 2026 con ricevuta di un altro anno")
    expect(labels).toContain("Ricevute 2026 per pagamenti di un altro anno")
  })
})

describe("04_Ricevute", () => {
  const rows = rowsOf([
    receipt(1),
    receipt(2, { status: "CANCELLED", amountCents: 9900 }),
    receipt(3, {
      amountCents: 4000,
      payment: {
        method: "CASH",
        paymentDate: d("2026-12-04"),
        athlete: { dateOfBirth: d("2015-03-01") },
      },
      description: null,
      lines: [
        { description: "Contributo di iscrizione", amountCents: 1000, feeType: "ASSOCIATION" },
        { description: "Contributo mensile", amountCents: 3000, feeType: "MONTHLY" },
      ],
    }),
  ])
  const header = rows.findIndex((r) => r[0] === "Numero")

  it("quadratura in testa, importi come numeri", () => {
    expect(rows.slice(0, 4)).toEqual([
      ["Quadratura 2026", "Importo (€)", "Numero"],
      ["Entrate 2026", 110.5, 3],
      ["Ricevute emesse", 80.5, 2],
      ["Pagamenti senza ricevuta", 30, 1],
    ])
  })

  it("una riga per ricevuta, annullate comprese", () => {
    expect(rows[header + 1]).toEqual([
      "IAD/2026/1",
      "05/12/2026",
      "Anna Prova",
      "PRVNNA80A41A509X",
      "Lia Prova",
      "Contributo mensile di dicembre 2026",
      40.5,
      undefined,
      "POS",
      "sì",
      "valida",
      "04/12/2026",
    ])
    // Annullata: «Importo» vuoto, la cifra nella colonna accanto
    expect(rows[header].slice(6, 8)).toEqual(["Importo (€)", "Importo annullato (€)"])
    expect(rows[header + 2].slice(6, 11)).toEqual([
      undefined,
      99,
      "POS",
      "no",
      "annullata",
    ])
    // Contanti: non detraibile; più scadenze: tutte nella causale
    expect(rows[header + 3].slice(5, 10)).toEqual([
      "Contributo di iscrizione + Contributo mensile",
      40,
      undefined,
      "Contanti",
      "no",
    ])
  })

  it("la somma della colonna «Importo» è il totale in fondo, e torna con la quadratura", () => {
    const last = rows[rows.length - 1]
    const column = rows.slice(header + 1, -1).map((r) => Number(r[6] ?? 0))
    expect(column.reduce((sum, n) => sum + n, 0)).toBe(last[6])
    expect([last[0], last[6]]).toEqual(["Totale ricevute valide", 80.5])
    expect(rows).toHaveLength(header + 1 + 3 + 1)
  })
})
