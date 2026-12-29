import { readFileSync } from "node:fs"

import { describe, expect, it } from "vitest"

import { athleteCreateSchema } from "@/lib/schemas/athlete"
import { enrollmentCreateSchema } from "@/lib/schemas/enrollment"

import { FORM_ERRORS_MESSAGE, hasErrorIn } from "./use-form-error-guide"

const source = (file: string) => readFileSync(`src/${file}`, "utf8")
const ADMIN = "app/(admin)/admin"

describe("errori nelle sezioni chiuse", () => {
  it("una sezione si apre solo per i suoi campi", () => {
    const errors = { fiscalCode: { type: "custom" } }
    expect(hasErrorIn(errors, ["fiscalCode", "residenceCap"])).toBe(true)
    expect(hasErrorIn(errors, ["email", "phone"])).toBe(false)
  })

  it("il messaggio è quello concordato", () => {
    expect(FORM_ERRORS_MESSAGE).toBe("Controlla i campi segnati")
  })

  // Il caso dell'audit: 13 caratteri sono un errore su fiscalCode, che sta
  // nella sezione «Anagrafica completa»
  it("un codice fiscale di 13 caratteri è un errore su quel campo", () => {
    const parsed = athleteCreateSchema.safeParse({
      firstName: "Prova",
      lastName: "Finta",
      dateOfBirth: new Date("2015-05-05"),
      gender: "F",
      fiscalCode: "ABCDEF12G34H5",
    })
    expect(parsed.success).toBe(false)
    expect(parsed.error?.issues.map((i) => i.path[0])).toEqual(["fiscalCode"])
  })

  // Ogni campo disegnato in una sezione deve essere fra quelli che la aprono
  it.each([
    ["components/forms/anagrafica-completa-section.tsx", "SECTION_FIELDS"],
    [`${ADMIN}/athletes/_components/athlete-contact-fields.tsx`, "CONTACT_FIELDS"],
  ])("%s: l'elenco dei campi è completo", (file, constant) => {
    const code = source(file)
    const list = code.match(new RegExp(`const ${constant} = \\[([^\\]]*)\\]`))?.[1] ?? ""
    const listed = [...list.matchAll(/"(\w+)"/g)].map((m) => m[1]).sort()
    const drawn = [...code.matchAll(/name=\{?"(\w+)"/g)].map((m) => m[1]).sort()
    expect(drawn.length).toBeGreaterThan(1)
    expect(listed).toEqual(drawn)
  })

  it.each([
    `${ADMIN}/athletes/_components/athlete-form.tsx`,
    `${ADMIN}/parents/_components/parent-form.tsx`,
    `${ADMIN}/athletes/_components/enroll-course-dialog.tsx`,
    `${ADMIN}/courses/[id]/_components/schedule-form-dialog.tsx`,
  ])("%s avvisa e porta al campo", (file) => {
    const code = source(file)
    expect(code).toContain("form.handleSubmit(onSubmit, onInvalid)")
    expect(code).toContain("ref={formRef}")
    expect(code).toContain("shouldFocusError: false")
  })

  it("«Dovuto ridotto» senza importo resta un errore, con un testo italiano", () => {
    const base = {
      courseId: "00000000-0000-4000-8000-000000000001",
      firstMonth: "REDUCED" as const,
    }
    for (const firstMonthAmountCents of [undefined, 0, Number.NaN]) {
      const parsed = enrollmentCreateSchema.safeParse({ ...base, firstMonthAmountCents })
      expect(parsed.error?.issues[0]).toMatchObject({
        path: ["firstMonthAmountCents"],
        message: expect.stringContaining("importo ridotto"),
      })
    }
  })
})
