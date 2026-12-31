import { describe, expect, it } from "vitest"

import { academicYearSchema } from "@/lib/schemas/academic-year"
import { dateOnly } from "@/lib/utils/date-only"

import {
  academicYearState,
  isBackwardRollover,
  suggestAcademicYear,
  yearRestoredTonight,
} from "./academic-year-plan"

const year = (start: number, isCurrent = false, associationFeeCents = 3500) => ({
  label: `${start}-${start + 1}`,
  startDate: dateOnly(start, 8, 1),
  endDate: dateOnly(start + 1, 5, 30),
  isCurrent,
  associationFeeCents,
  monthlyRenewalDay: 12,
})
const TODAY = dateOnly(2026, 11, 31)

describe("suggestAcademicYear", () => {
  it("parte dall'anno corrente: nome, date, contributo", () => {
    expect(suggestAcademicYear([year(2026, true), year(2025, false, 3000)], TODAY)).toEqual({
      label: "2027-2028",
      startDate: dateOnly(2027, 8, 1),
      endDate: dateOnly(2028, 5, 30),
      associationFeeEur: 35,
      monthlyRenewalDay: 12,
    })
  })

  it("se il successivo c'è già propone quello dopo ancora", () => {
    expect(suggestAcademicYear([year(2027), year(2026, true)], TODAY).label).toBe("2028-2029")
  })

  it("senza anni parte da quello solare", () => {
    expect(suggestAcademicYear([], TODAY).label).toBe("2026-2027")
  })

  it("la proposta passa la validazione", () => {
    expect(academicYearSchema.safeParse(suggestAcademicYear([year(2026, true)], TODAY)).success).toBe(true)
  })
})

describe("date che corrispondono al nome", () => {
  const base = {
    label: "2027-2028",
    startDate: dateOnly(2027, 8, 1),
    endDate: dateOnly(2028, 5, 30),
    associationFeeEur: 35,
    monthlyRenewalDay: 10,
  }
  const issues = (patch: Partial<typeof base>) =>
    academicYearSchema.safeParse({ ...base, ...patch }).error?.issues.map((i) => i.path[0])

  it("rifiuta inizio o fine di un altro anno, sul campo giusto", () => {
    expect(issues({})).toBeUndefined()
    expect(issues({ startDate: dateOnly(2026, 8, 1) })).toEqual(["startDate"])
    expect(issues({ endDate: dateOnly(2027, 11, 31) })).toEqual(["endDate"])
    expect(issues({ endDate: dateOnly(2029, 5, 30) })).toEqual(["endDate"])
  })
})

describe("academicYearState", () => {
  it("un anno non ancora iniziato è futuro, non storico", () => {
    expect(academicYearState(year(2027), TODAY)).toBe("future")
    expect(academicYearState(year(2025), TODAY)).toBe("past")
    expect(academicYearState(year(2027, true), TODAY)).toBe("current")
    expect(academicYearState(year(2027), dateOnly(2027, 8, 1))).toBe("past")
  })
})

describe("passaggio automatico", () => {
  it("va solo in avanti", () => {
    expect(isBackwardRollover(year(2027, true), year(2026))).toBe(true)
    expect(isBackwardRollover(year(2026, true), year(2027))).toBe(false)
    expect(isBackwardRollover(null, year(2027))).toBe(false)
  })

  it("scegliendo un anno più vecchio dice quale torna corrente la notte", () => {
    const years = [year(2025), year(2026, true), year(2027)]
    expect(yearRestoredTonight(years, year(2025), TODAY)?.label).toBe("2026-2027")
    expect(yearRestoredTonight(years, year(2027), TODAY)).toBeNull()
    // D'estate nessun anno copre oggi: il cron non tocca niente
    expect(yearRestoredTonight(years, year(2025), dateOnly(2027, 6, 15))).toBeNull()
  })
})
