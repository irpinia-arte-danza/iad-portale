import { describe, expect, it } from "vitest"

import { dateOnly } from "@/lib/utils/date-only"

import {
  describeScheduleChange,
  sameSlot,
  scheduleNote,
  scheduleStateOn,
} from "./schedule-validity"

const tuesday = {
  dayOfWeek: 2,
  startTime: "16:30",
  endTime: "17:30",
  location: "Sala A",
}
const JAN = (day: number) => dateOnly(2027, 0, day)

describe("describeScheduleChange", () => {
  it("dice fino a quando resta e da quando cambia", () => {
    expect(describeScheduleChange(tuesday, { ...tuesday, dayOfWeek: 4 }, JAN(12))).toBe(
      "Fino all'11/01 resta martedì 16:30. Dal 12/01 diventa giovedì 16:30.",
    )
  })

  it("preposizioni davanti a 8 e 11, e cambio di mese", () => {
    expect(describeScheduleChange(tuesday, { ...tuesday, dayOfWeek: 4 }, JAN(11))).toContain(
      "Dall'11/01 diventa",
    )
    expect(
      describeScheduleChange(tuesday, { ...tuesday, dayOfWeek: 4 }, dateOnly(2027, 1, 1)),
    ).toContain("Fino al 31/01 resta")
  })

  it("se cambia solo la fine scrive tutta la fascia, se cambia il luogo il luogo", () => {
    expect(describeScheduleChange(tuesday, { ...tuesday, endTime: "18:00" }, JAN(12))).toBe(
      "Fino all'11/01 resta martedì 16:30–17:30. Dal 12/01 diventa martedì 16:30–18:00.",
    )
    expect(describeScheduleChange(tuesday, { ...tuesday, location: null }, JAN(12))).toBe(
      "Fino all'11/01 resta martedì 16:30–17:30 (Sala A). Dal 12/01 diventa martedì 16:30–17:30 (senza luogo).",
    )
  })
})

describe("orario valido in un giorno", () => {
  const old = { validFrom: dateOnly(2026, 8, 7), validTo: JAN(11) }
  const next = { validFrom: JAN(12), validTo: null }

  it("l'ultimo giorno vale ancora il vecchio, dal giorno dopo il nuovo", () => {
    expect(scheduleStateOn(old, JAN(11))).toBe("current")
    expect(scheduleStateOn(next, JAN(11))).toBe("future")
    expect(scheduleStateOn(old, JAN(12))).toBe("ended")
    expect(scheduleStateOn(next, JAN(12))).toBe("current")
  })

  it("annota il cambio in arrivo, non una fine qualsiasi", () => {
    expect(scheduleNote(old, [old, next], JAN(3))).toBe("fino all'11/01")
    expect(scheduleNote(next, [old, next], JAN(3))).toBe("dal 12/01")
    expect(scheduleNote(next, [next], JAN(12))).toBeNull()
    const untilJune = { validFrom: dateOnly(2026, 8, 7), validTo: dateOnly(2027, 5, 30) }
    expect(scheduleNote(untilJune, [untilJune], JAN(3))).toBeNull()
  })
})

describe("sameSlot", () => {
  it("luogo vuoto e assente sono la stessa cosa", () => {
    expect(sameSlot({ ...tuesday, location: null }, { ...tuesday, location: "" })).toBe(true)
    expect(sameSlot(tuesday, { ...tuesday, startTime: "17:00" })).toBe(false)
  })
})
