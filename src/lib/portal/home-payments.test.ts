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

  it("ritardo e prossimi 30 giorni, con i mesi dopo a parte", () => {
    const due = summarizeDue(rate, OGGI)
    expect(due).toMatchObject({ overdueCents: 7000, laterCents: 8500 })
    expect(due.upcoming).toEqual([
      { dueDate: d("2027-01-10"), amountCents: 8500, what: null },
    ])
    expect(due.now.map((s) => s.overdue)).toEqual([true, true, false, false])
    expect(due.later).toHaveLength(2)
  })

  it("stage l'8 e rata il 10: due righe, e la rata resta nelle causali", () => {
    const due = summarizeDue(
      [
        ...rate,
        rata("2027-01-08", 3000, undefined, "STAGE", "Iscrizione Stage «Hip hop»"),
      ],
      OGGI,
    )
    expect(due.upcoming).toEqual([
      { dueDate: d("2027-01-08"), amountCents: 3000, what: "stage" },
      { dueDate: d("2027-01-10"), amountCents: 8500, what: null },
    ])
    expect(paymentReferences(due.now).map((r) => r.amountCents)).toEqual([10500, 3000, 5000])
  })

  it("nella stessa data si dice cosa c'è insieme", () => {
    const { upcoming } = summarizeDue(
      [
        rata("2027-01-10", 3000, undefined, "COSTUME"),
        rata("2027-01-10", 3500),
        rata("2027-01-10", 3000, undefined, "STAGE"),
      ],
      OGGI,
    )
    expect(upcoming).toEqual([
      { dueDate: d("2027-01-10"), amountCents: 9500, what: "contributi, stage e costumi" },
    ])
  })

  it("il trentesimo giorno è dentro, il trentunesimo no; oggi non è ritardo", () => {
    const due = summarizeDue(
      [rata("2027-01-03", 100), rata("2027-02-02", 200), rata("2027-02-03", 400)],
      OGGI,
    )
    expect(due.upcoming.map((u) => u.amountCents)).toEqual([100, 200])
    expect(due).toMatchObject({ overdueCents: 0, laterCents: 400 })
  })

  it("solo ritardi, niente di aperto, tutto oltre i 30 giorni", () => {
    expect(summarizeDue([rata("2026-12-10", 3500)], OGGI)).toMatchObject({
      overdueCents: 3500,
      upcoming: [],
    })
    expect(summarizeDue([], OGGI)).toMatchObject({ now: [], later: [] })
    expect(summarizeDue([rata("2027-03-10", 3500)], OGGI)).toMatchObject({
      now: [],
      laterCents: 3500,
    })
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
