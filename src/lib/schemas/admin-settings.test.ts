import { describe, expect, it } from "vitest"

import { ricevuteSchema, type RicevuteValues } from "./admin-settings"

const base: RicevuteValues = {
  receiptPrefix: "IAD/",
  receiptNumber: 12,
  receiptYearMode: "CALENDAR",
  receiptResetMode: "CALENDAR",
  receiptDigits: 3,
  receiptFooter: "",
}

function errore(
  receiptYearMode: RicevuteValues["receiptYearMode"],
  receiptResetMode: RicevuteValues["receiptResetMode"],
) {
  const result = ricevuteSchema.safeParse({
    ...base,
    receiptYearMode,
    receiptResetMode,
  })
  return result.success ? null : result.error.issues[0]
}

describe("ricevuteSchema: anno nel numero e riavvio", () => {
  it("anno accademico con riavvio per anno solare: rifiutato, e dice perché", () => {
    const issue = errore("ACADEMIC", "CALENDAR")
    expect(issue?.path).toEqual(["receiptResetMode"])
    expect(issue?.message).toContain("a gennaio si ripartirebbe da 1")
    expect(issue?.message).toContain("«Ogni anno accademico»")
  })

  it("anno solare con riavvio per anno accademico: rifiutato, e dice perché", () => {
    const issue = errore("CALENDAR", "ACADEMIC")
    expect(issue?.path).toEqual(["receiptResetMode"])
    expect(issue?.message).toContain("a settembre si ripartirebbe da 1")
    expect(issue?.message).toContain("«Ogni anno solare»")
  })

  it("stesso anno nel numero e nel riavvio: accettato", () => {
    expect(errore("CALENDAR", "CALENDAR")).toBeNull()
    expect(errore("ACADEMIC", "ACADEMIC")).toBeNull()
  })

  it("serie che non riparte mai: accettata con qualunque anno", () => {
    expect(errore("NONE", "NEVER")).toBeNull()
    expect(errore("CALENDAR", "NEVER")).toBeNull()
    expect(errore("ACADEMIC", "NEVER")).toBeNull()
  })
})
