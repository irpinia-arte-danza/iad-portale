import { describe, expect, it } from "vitest"

import { resolveCommunicationContact } from "./recipient"

const at = new Date("2027-01-05T10:00:00Z")
const minor = new Date("2014-05-01")
const adult = new Date("1985-05-01")

function athlete(
  dateOfBirth: Date,
  parent?: { phone: string | null; email?: string | null },
) {
  return {
    firstName: "Lia",
    lastName: "Prova",
    email: "lia@example.com",
    phone: "333 0000001",
    dateOfBirth,
    parentRelations: parent
      ? [{ parent: { id: "p1", firstName: "Anna", lastName: "Prova", email: null, ...parent } }]
      : [],
  }
}

describe("contatto per WhatsApp", () => {
  it("il genitore, con il suo telefono", () => {
    expect(
      resolveCommunicationContact(athlete(minor, { phone: "392 1234567" }), at),
    ).toMatchObject({ name: "Anna Prova", phone: "392 1234567", parentId: "p1" })
  })

  it("genitore senza telefono: nessun numero, mai quello dell'allieva", () => {
    for (const phone of [null, "", "  "]) {
      const contact = resolveCommunicationContact(athlete(minor, { phone }), at)
      expect(contact).toMatchObject({ phone: null, email: null })
    }
    expect(
      resolveCommunicationContact(athlete(adult, { phone: null }), at)?.phone,
    ).toBeNull()
  })

  it("minorenne senza genitori: nessuno", () => {
    expect(resolveCommunicationContact(athlete(minor), at)).toBeNull()
  })

  it("maggiorenne senza genitori: lei", () => {
    expect(resolveCommunicationContact(athlete(adult), at)).toMatchObject({
      phone: "333 0000001",
      isAthlete: true,
      parentId: null,
    })
  })
})
