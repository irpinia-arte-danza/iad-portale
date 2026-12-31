import { describe, expect, it } from "vitest"

import {
  athleteMatches,
  duplicateHref,
  duplicateTitle,
  parentMatches,
  pendingDuplicates,
  phoneKey,
  type AthleteDuplicate,
} from "./duplicates"
import { familyDefaults } from "./family-defaults"

const rosa = {
  firstName: "Rosa",
  lastName: "Abate",
  email: "rosa@example.com",
  phone: "+39 333 1234567",
  fiscalCode: null,
}
const altra = { firstName: "Ada", lastName: "Bruno" }

describe("genitori", () => {
  it("telefono: prefisso e spazi non contano", () => {
    for (const phone of ["3331234567", "333 1234567", "+393331234567", "00393331234567"]) {
      expect(phoneKey(phone)).toBe("3331234567")
      expect(parentMatches({ ...altra, phone }, rosa)).toEqual(["phone"])
    }
    // Un numero che comincia per 39 senza prefisso resta com'è
    expect(phoneKey("391 1234567")).toBe("3911234567")
  })

  it("nome: maiuscole, accenti, apostrofi, spazi e ordine non contano", () => {
    const nicolo = { firstName: "Nicolò", lastName: "D'Amico" }
    expect(parentMatches({ firstName: "nicolo", lastName: "D’AMICO " }, nicolo)).toEqual(["name"])
    expect(parentMatches({ firstName: "Abate", lastName: "Rosa" }, rosa)).toEqual(["name"])
  })

  it("campi vuoti non coincidono fra loro", () => {
    const vuota = { ...altra, email: "", phone: "", fiscalCode: "" }
    expect(parentMatches(vuota, { ...rosa, email: null, phone: null })).toEqual([])
  })
})

describe("allieve", () => {
  const beatrice = {
    firstName: "Beatrice",
    lastName: "Abate",
    dateOfBirth: new Date("2013-07-10"),
    fiscalCode: "BTABRC13L50A509X",
  }

  it("stesso nome conta solo con la stessa data di nascita", () => {
    const input = { ...beatrice, fiscalCode: "" }
    expect(athleteMatches(input, beatrice)).toEqual(["nameAndBirthDate"])
    expect(athleteMatches({ ...input, dateOfBirth: new Date("2015-01-01") }, beatrice)).toEqual([])
  })

  it("il codice fiscale non si può accettare, il nome sì", () => {
    const base = {
      kind: "athlete",
      name: "Beatrice Abate",
      dateOfBirth: beatrice.dateOfBirth,
      isMale: false,
      inTrash: false,
    } as const
    const nome: AthleteDuplicate = { ...base, id: "1", matches: ["nameAndBirthDate"] }
    const cf: AthleteDuplicate = { ...base, id: "2", matches: ["fiscalCode"] }
    expect(pendingDuplicates([nome, cf], ["1", "2"])).toEqual([cf])
    expect(pendingDuplicates([nome, cf], [])).toEqual([cf, nome])
    expect(duplicateTitle(nome)).toBe("C'è già Beatrice Abate, nata il 10/07/2013.")
    expect(duplicateHref({ ...nome, inTrash: true })).toBe("/admin/cestino?categoria=athletes")
  })
})

describe("Aggiungi figlia", () => {
  const casa = {
    residenceStreet: "Via Roma",
    residenceNumber: "1",
    residenceCity: "Montella",
    residenceProvince: "AV",
    residenceCap: "83048",
  }
  const senzaCasa = {
    residenceStreet: null,
    residenceNumber: null,
    residenceCity: null,
    residenceProvince: null,
    residenceCap: null,
  }

  it("cognome e parentela della sorella, residenza del genitore se lei non l'ha", () => {
    const result = familyDefaults({
      lastName: "Abate",
      ...casa,
      athleteRelations: [
        {
          relationship: "MOTHER",
          athlete: { lastName: "Bruno", createdAt: new Date("2026-09-01"), ...senzaCasa },
        },
      ],
    })
    expect(result.relationship).toBe("MOTHER")
    expect(result.values).toMatchObject({ lastName: "Bruno", residenceStreet: "Via Roma" })
  })

  it("prima figlia: cognome del genitore, parentela da scegliere", () => {
    const result = familyDefaults({ lastName: "Abate", ...senzaCasa, athleteRelations: [] })
    expect(result.relationship).toBeNull()
    expect(result.values).toMatchObject({ lastName: "Abate", residenceStreet: "" })
  })
})
