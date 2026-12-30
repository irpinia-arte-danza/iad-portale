import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { defaultExportYear } from "@/lib/years/year-context"

import { AnnualExportForm } from "./annual-export-form"

const none = { count: 0, cents: 0 }
const year = (y: number, missing = none) => ({
  missingHref: `/admin/payments?ricevuta=mancante&anno=${y}`,
  reconciliation: {
    year: y,
    income: { count: 3, cents: 10000 },
    receipts: { count: 2, cents: 7000 },
    missing,
    receiptedElsewhere: none,
    forOtherYears: none,
    unexplainedCents: 0,
  },
})
const YEARS = [
  { year: 2027, isCurrent: true, isClosed: false, hasData: false, ...year(2027) },
  {
    year: 2026,
    isCurrent: false,
    isClosed: false,
    hasData: true,
    ...year(2026, { count: 1, cents: 3000 }),
  },
]

describe("defaultExportYear", () => {
  it.each([
    ["2027-01-03", 2026],
    ["2027-06-30", 2026],
    ["2027-07-01", 2027],
  ])("il %s propone il %s", (today, expected) => {
    expect(defaultExportYear([2027, 2026], today)).toBe(expected)
  })

  it("anno prima mancante: quello che c'è; nessuno: null", () => {
    expect(defaultExportYear([2026], "2026-03-01")).toBe(2026)
    expect(defaultExportYear([], "2027-01-03")).toBeNull()
  })
})

describe("AnnualExportForm", () => {
  it("il tasto nomina l'anno, senza avviso se ha movimenti", () => {
    const html = renderToStaticMarkup(<AnnualExportForm years={YEARS} defaultYear={2026} />)
    expect(html).toContain("Scarica 2026")
    expect(html).not.toContain("non ha movimenti")
  })

  it("anno vuoto: avviso ambra", () => {
    const html = renderToStaticMarkup(<AnnualExportForm years={YEARS} defaultYear={2027} />)
    expect(html).toContain("Il 2027 non ha movimenti")
    expect(html).toContain("text-status-fix")
  })

  it("quadratura dell'anno scelto, con «Vedi» solo se manca qualcosa", () => {
    const html = renderToStaticMarkup(<AnnualExportForm years={YEARS} defaultYear={2026} />)
    expect(html.replace(/<[^>]+>|\u00a0/g, " ").replace(/\s+/g, " ")).toContain(
      "Entrate 2026: 100,00 € · Ricevute emesse: 70,00 € · Pagamenti senza ricevuta: 1 (30,00 €) · Vedi",
    )
    expect(html).toContain("ricevuta=mancante&amp;anno=2026")
    expect(
      renderToStaticMarkup(<AnnualExportForm years={YEARS} defaultYear={2027} />),
    ).not.toContain("Vedi")
  })
})
