import { describe, expect, it } from "vitest"

import { compareScadenze } from "./order"

const row = (id: string, day: number, lastName: string, firstName: string, amountCents = 4000) => ({
  id,
  dueDate: new Date(Date.UTC(2027, 0, day)),
  amountCents,
  athlete: { lastName, firstName },
})

const rows = [
  row("1", 10, "Volpe", "Rebecca"),
  row("2", 10, "D'Amico", "Zoe", 5000),
  row("3", 10, "Volpe", "Anna"),
  row("4", 5, "Zito", "Lia"),
  row("5", 10, "d'amico", "Bea"),
]
const ids = (sort?: Parameters<typeof compareScadenze>[0]) =>
  [...rows].sort(compareScadenze(sort)).map((r) => r.id).join("")

describe("ordine delle scadenze", () => {
  it("per data, poi cognome e nome: le sorelle vicine", () => {
    expect(ids()).toBe("45231")
  })
  it("data decrescente: i nomi restano dalla A alla Z", () => {
    expect(ids("dueDate_desc")).toBe("52314")
  })
  it("per importo, a parità per nome", () => {
    expect(ids("amount_desc")).toBe("25314")
  })
})
