import type { FeeType } from "@prisma/client"
import { describe, expect, it } from "vitest"

import { courseLabeler, paymentReferences, summarizeDue } from "./home-payments"

const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`)
const OGGI = new Date("2027-01-03T10:00:00.000Z")

let n = 0
const rata = (
  dueDate: string,
  amountCents: number,
  athleteName = "Ludovica Basile",
  feeType: FeeType = "MONTHLY",
  description = "Contributo mensile",
) => ({
  id: `s${++n}`,
  feeType,
  dueDate: d(dueDate),
  amountCents,
  description,
  athleteId: athleteName,
  athleteName,
})

describe("quanto devo adesso", () => {
  const rate = [
    rata("2026-11-10", 3500),
    rata("2026-12-10", 3500),
    rata("2027-01-10", 3500),
    rata("2027-01-10", 5000, "Sara Basile"),
    rata("2027-02-10", 3500),
    rata("2027-02-10", 5000, "Sara Basile"),
  ]

  it("ritardo e prossima scadenza, con i mesi dopo a parte", () => {
    const due = summarizeDue(rate, OGGI)
    expect(due).toMatchObject({
      overdueCents: 7000,
      nextCents: 8500,
      nextDate: d("2027-01-10"),
      laterCents: 8500,
    })
    expect(due.now.map((s) => s.overdue)).toEqual([true, true, false, false])
    expect(due.later).toHaveLength(2)
  })

  it("solo ritardi: nessuna prossima scadenza; niente di aperto: tutto a zero", () => {
    expect(summarizeDue([rata("2026-12-10", 3500)], OGGI)).toMatchObject({
      overdueCents: 3500,
      nextCents: 0,
      nextDate: null,
    })
    expect(summarizeDue([], OGGI)).toMatchObject({ now: [], nextDate: null })
  })

  it("la causale copre solo quelle rate, con l'importo", () => {
    expect(
      paymentReferences(summarizeDue(rate, OGGI).now).map((r) => [
        r.reference,
        r.amountCents,
      ]),
    ).toEqual([
      ["Contributi novembre e dicembre 2026 e gennaio 2027 · Ludovica Basile", 10500],
      ["Contributo gennaio 2027 · Sara Basile", 5000],
    ])
  })

  it("stage, saggio e costumi hanno ognuno la sua causale", () => {
    const refs = paymentReferences([
      rata("2026-12-10", 3500),
      rata("2026-12-20", 3000, undefined, "STAGE", "Iscrizione Stage «Hip hop»"),
      rata("2026-12-20", 4000, undefined, "COSTUME", "Costume «Cigno»"),
    ])
    expect(refs.map((r) => [r.reference, r.amountCents])).toEqual([
      ["Contributo dicembre 2026 · Ludovica Basile", 3500],
      ["Iscrizione Stage «Hip hop» · Ludovica Basile", 3000],
      ["Costume «Cigno» · Ludovica Basile", 4000],
    ])
  })
})

describe("due corsi nello stesso mese", () => {
  const linea = (month: string, courseName: string, athleteId = "a") => ({
    feeType: "MONTHLY" as const,
    dueDate: d(`${month}-10`),
    description: `Contributo di ${month}`,
    courseName,
    athleteId,
  })
  const classica = linea("2027-01", "Classica")
  const moderna = linea("2027-01", "Moderna")
  const febbraio = linea("2027-02", "Classica")
  const label = courseLabeler([classica, moderna, febbraio, linea("2027-02", "Moderna", "b")])

  it("il nome del corso compare solo dove serve", () => {
    expect(label("a", classica)).toBe("Contributo di 2027-01 · Classica")
    expect(label("a", moderna)).toBe("Contributo di 2027-01 · Moderna")
    // A febbraio l'altro corso è di un'altra figlia: niente da distinguere
    expect(label("a", febbraio)).toBe("Contributo di 2027-02")
  })
})
