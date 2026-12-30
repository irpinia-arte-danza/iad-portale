import { describe, expect, it } from "vitest"

import { cardHolderMismatch } from "./holder-mismatch"

const day = (iso: string) => new Date(`${iso}T00:00:00Z`)
const athlete = { firstName: "Maria Grazia", lastName: "D'Angelo", dateOfBirth: day("2014-03-02") }
const person = (name: string, dob: string) => ({
  name,
  tokens: name.split(" "),
  dateOfBirth: day(dob),
  gender: "F" as const,
})

describe("cardHolderMismatch", () => {
  it("stessa persona, anche scritta in altro ordine", () => {
    expect(cardHolderMismatch(person("DANGELO MARIAGRAZIA", "2014-03-02"), athlete)).toBeNull()
    expect(cardHolderMismatch(person("MARIA GRAZIA DANGELO", "2014-03-02"), athlete)).toBeNull()
  })

  it("nome diverso o data diversa: i due nomi da mostrare", () => {
    expect(cardHolderMismatch(person("ROSSI ANNA", "2014-03-02"), athlete)).toMatchObject({
      fileName: "ROSSI ANNA",
      athleteName: "Maria Grazia D'Angelo",
    })
    expect(cardHolderMismatch(person("MARIA GRAZIA DANGELO", "2012-03-02"), athlete)).not.toBeNull()
  })

  it("intestataria non leggibile: niente da confrontare", () => {
    expect(cardHolderMismatch(null, athlete)).toBeNull()
  })
})
