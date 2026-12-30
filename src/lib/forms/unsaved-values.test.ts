import { describe, expect, it } from "vitest"

import { sameFormValues } from "./unsaved-values"

describe("sameFormValues", () => {
  it("scritto e poi cancellato: niente da perdere", () => {
    expect(
      sameFormValues({ name: "", email: undefined }, { name: undefined, email: null }),
    ).toBe(true)
    expect(sameFormValues({ kinds: [] }, {})).toBe(true)
  })

  it("un campo diverso basta", () => {
    expect(sameFormValues({ name: "Anna" }, { name: "" })).toBe(false)
    expect(sameFormValues({ a: 1, b: "x" }, { a: 1 })).toBe(false)
  })

  it("le date si confrontano per giorno e ora, non per oggetto", () => {
    expect(
      sameFormValues(new Date("2026-09-01"), new Date("2026-09-01")),
    ).toBe(true)
    expect(
      sameFormValues(new Date("2026-09-01"), new Date("2026-09-02")),
    ).toBe(false)
  })

  it("elenchi e oggetti annidati", () => {
    const teachers = [{ teacherId: "t1", isPrimary: true }]
    expect(sameFormValues({ teachers }, { teachers: [{ ...teachers[0] }] })).toBe(true)
    expect(
      sameFormValues({ teachers }, { teachers: [{ teacherId: "t1", isPrimary: false }] }),
    ).toBe(false)
  })

  it("zero e casella spenta sono valori, non campi vuoti", () => {
    expect(sameFormValues({ fee: 0 }, {})).toBe(false)
    expect(sameFormValues({ payer: false }, { payer: true })).toBe(false)
  })
})
