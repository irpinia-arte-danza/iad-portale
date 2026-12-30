import { describe, expect, it } from "vitest"

import { leftOutLabel } from "./reminder-plan"

const p = (id: string, lastName: string, firstName = "Lia") => ({ id, lastName, firstName })

describe("leftOutLabel", () => {
  it("raggruppa per motivo e fa i nomi", () => {
    const zoina = p("1", "Zoina")
    const gambale = p("2", "Gambale")
    const lepore = p("3", "Lepore")
    expect(
      leftOutLabel(
        [
          { athlete: zoina, reason: "NO_EMAIL" },
          { athlete: lepore, reason: "NO_PARENT" },
          { athlete: gambale, reason: "NO_EMAIL" },
          // Due mesi della stessa allieva: un nome solo
          { athlete: zoina, reason: "NO_EMAIL" },
        ],
        [zoina, gambale, lepore],
      ),
    ).toBe("Gambale e Zoina senza email: usa WhatsApp · Lepore senza genitore")
  })

  it("stesso cognome nella selezione: anche il nome", () => {
    const ada = p("1", "Zoina", "Ada")
    expect(
      leftOutLabel([{ athlete: ada, reason: "NO_EMAIL_NO_PHONE" }], [ada, p("2", "Zoina", "Bea")]),
    ).toBe("Zoina Ada senza email né telefono")
  })

  it("nessuno fuori: null", () => {
    expect(leftOutLabel([], [p("1", "Zoina")])).toBeNull()
  })
})
