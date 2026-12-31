import { afterEach, describe, expect, it, vi } from "vitest"

import { athleteCreateSchema } from "./athlete"
import { EMAIL_WITH_ACCESS } from "./email-with-access"
import { newGuardianParentSchema } from "./guardian"
import {
  parentCreateSchema,
  parentFormSchema,
  parentUpdateSchema,
} from "./parent"

const ALLIEVA = { firstName: "Giulia", lastName: "Esposito", gender: "F" as const }
const GENITORE = {
  firstName: "Anna",
  lastName: "Esposito",
  receivesEmailCommunications: true,
  remindersEnabled: true,
}

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`)

afterEach(() => {
  vi.useRealTimers()
})

describe.each([
  ["allieva", athleteCreateSchema, ALLIEVA],
  ["genitore", parentCreateSchema, GENITORE],
] as const)("data di nascita: %s", (_, schema, base) => {
  const errorFor = (iso: string) =>
    schema.safeParse({ ...base, dateOfBirth: day(iso) }).error?.issues.map((i) => i.message)

  it("l'anno scritto a metà non passa", () => {
    expect(errorFor("0016-03-12")).toEqual(["Controlla l'anno di nascita: dal 1900 in poi"])
    expect(errorFor("1899-12-31")).toHaveLength(1)
  })

  it("dal 1900 a oggi sì, domani no", () => {
    vi.useFakeTimers({ now: new Date("2026-12-30T10:00:00Z") })
    expect(errorFor("1900-01-01")).toBeUndefined()
    expect(errorFor("2026-12-30")).toBeUndefined()
    expect(errorFor("2026-12-31")).toEqual(["La data di nascita non può essere nel futuro"])
  })

  it("«oggi» è quello di adesso, non di quando il server è partito", () => {
    vi.useFakeTimers({ now: new Date("2027-02-01T10:00:00Z") })
    expect(errorFor("2027-01-31")).toBeUndefined()
  })
})

describe("genitore senza email o telefono", () => {
  it("si inserisce e si modifica", () => {
    for (const contacts of [{}, { email: "", phone: "" }]) {
      expect(parentCreateSchema.safeParse({ ...GENITORE, ...contacts }).success).toBe(true)
      expect(parentUpdateSchema.safeParse({ ...GENITORE, ...contacts }).success).toBe(true)
      expect(newGuardianParentSchema.safeParse({ ...GENITORE, ...contacts }).success).toBe(true)
    }
  })

  it("se ci sono, il formato conta ancora", () => {
    expect(parentCreateSchema.safeParse({ ...GENITORE, email: "anna@" }).success).toBe(false)
    expect(parentCreateSchema.safeParse({ ...GENITORE, phone: "12" }).success).toBe(false)
  })

  it("con un accesso l'email resta obbligatoria", () => {
    const schema = parentFormSchema({ hasAccess: true })
    const messages = (email?: string) =>
      schema.safeParse({ ...GENITORE, email }).error?.issues.map((i) => i.message)
    expect(messages("")).toEqual([EMAIL_WITH_ACCESS.PARENT])
    expect(messages(undefined)).toEqual([EMAIL_WITH_ACCESS.PARENT])
    expect(messages("anna@example.it")).toBeUndefined()
    expect(parentFormSchema({ hasAccess: false }).safeParse(GENITORE).success).toBe(true)
  })
})

describe("Collega genitore › Nuovo", () => {
  it("codice fiscale facoltativo, in maiuscolo, controllato", () => {
    const parse = (fiscalCode: string) =>
      newGuardianParentSchema.safeParse({ ...GENITORE, fiscalCode })
    expect(parse("spsnna80a41f546k").data?.fiscalCode).toBe("SPSNNA80A41F546K")
    expect(parse("").success).toBe(true)
    expect(parse("SPSNNA80").success).toBe(false)
  })
})
