import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { defaultExportYear } from "@/lib/years/year-context"

import { AnnualExportForm } from "./annual-export-form"

const YEARS = [
  { year: 2027, isCurrent: true, isClosed: false, hasData: false },
  { year: 2026, isCurrent: false, isClosed: false, hasData: true },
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
})
