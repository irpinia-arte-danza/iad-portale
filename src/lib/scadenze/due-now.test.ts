import { describe, expect, it } from "vitest"

import { splitOpenSchedules } from "./due-now"
import { canRemind, reminderBlocker } from "./still-due"

const AT = new Date("2027-01-03T09:00:00Z")
const day = (iso: string) => new Date(`${iso}T00:00:00Z`)
const rata = (iso: string, amountCents = 4000) => ({ dueDate: day(iso), amountCents })

describe("splitOpenSchedules (3 gennaio 2027)", () => {
  // Dieci mesi: due in ritardo, la prossima, sette dopo
  const mesi = [
    "2026-11-10", "2026-12-10", "2027-01-10", "2027-02-10", "2027-03-10",
    "2027-04-10", "2027-05-10", "2027-06-10", "2027-07-10", "2027-08-10",
  ].map((d) => rata(d))

  it("adesso: solo i ritardi e la prossima", () => {
    const split = splitOpenSchedules(mesi, AT)
    expect(split.now).toEqual(mesi.slice(0, 3))
    expect(split.later).toEqual(mesi.slice(3))
    expect(split).toMatchObject({ nowCents: 12000, overdueCents: 8000, laterCents: 28000 })
  })

  it("due corsi con la stessa scadenza sono tutti e due «la prossima»", () => {
    const split = splitOpenSchedules([rata("2027-01-10"), rata("2027-01-10", 3000), rata("2027-02-10")], AT)
    expect(split.nowCents).toBe(7000)
    expect(split.later).toHaveLength(1)
  })

  it("solo ritardi, o niente", () => {
    expect(splitOpenSchedules([rata("2026-12-10")], AT).later).toEqual([])
    expect(splitOpenSchedules([], AT)).toMatchObject({ now: [], later: [], nowCents: 0 })
  })
})

describe("si sollecita solo chi è in ritardo", () => {
  it.each([
    ["MONTHLY", "2026-12-10", true],
    ["ASSOCIATION", "2026-12-10", true],
    ["MONTHLY", "2027-01-03", false],
    ["MONTHLY", "2027-01-10", false],
    ["STAGE", "2026-12-10", false],
    ["SHOWCASE_1", "2026-12-10", false],
    ["SHOWCASE_2", "2026-12-10", false],
    ["COSTUME", "2026-12-10", false],
  ] as const)("%s del %s → %s", (feeType, due, expected) => {
    expect(canRemind({ feeType, dueDate: day(due) }, AT)).toBe(expected)
  })

  it("il server lo ricontrolla e dice perché", () => {
    expect(reminderBlocker({ status: "DUE", dueDate: day("2027-01-10") }, AT)).toContain("non ancora scaduta")
    expect(reminderBlocker({ status: "DUE", dueDate: day("2026-12-10") }, AT)).toBeNull()
  })
})
