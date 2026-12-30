import { describe, expect, it } from "vitest"

import { formatEuroText, parseEuroText } from "./euro-input"

// Come farebbe un modulo: dal testo ai centesimi salvati
const cents = (text: string) => Math.round((parseEuroText(text) ?? NaN) * 100)

describe("parseEuroText", () => {
  it("«12,50» è 12,50 €, mai 50 né 1250", () => {
    expect(parseEuroText("12,50")).toBe(12.5)
    expect(cents("12,50")).toBe(1250)
    expect(parseEuroText("12.50")).toBe(12.5)
  })

  it("scritto un tasto alla volta non passa mai da un'altra cifra", () => {
    expect(["1", "12", "12,", "12,5", "12,50"].map(parseEuroText)).toEqual([
      1, 12, 12, 12.5, 12.5,
    ])
  })

  it("il punto con tre cifre separa le migliaia", () => {
    expect(parseEuroText("1.250")).toBe(1250)
    expect(parseEuroText("1.250,50")).toBe(1250.5)
    expect(parseEuroText("€ 1.250,00")).toBe(1250)
  })

  it("vuoto non è zero", () => {
    expect(parseEuroText("")).toBeUndefined()
    expect(parseEuroText(",")).toBeUndefined()
    expect(parseEuroText("0")).toBe(0)
  })

  it("quello che non è un importo si rifiuta", () => {
    for (const text of ["abc", "-5", "12,,5", "12,505", "1,250.50", "1e3"]) {
      expect(parseEuroText(text)).toBeNull()
    }
  })
})

describe("formatEuroText", () => {
  it("due decimali sempre", () => {
    expect(formatEuroText(12.5)).toBe("12,50")
    expect(formatEuroText(50)).toBe("50,00")
    expect(formatEuroText(0)).toBe("0,00")
    expect(formatEuroText(undefined)).toBe("")
  })

  it("quello che si mostra si rilegge uguale", () => {
    for (const eur of [0.01, 12.5, 999.99, 1250, 10000]) {
      expect(parseEuroText(formatEuroText(eur))).toBe(eur)
    }
  })
})
