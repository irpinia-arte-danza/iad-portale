import { describe, expect, it, vi } from "vitest"

import { stageCreateSchema, stageUpdateSchema } from "@/lib/schemas/stage"

import { deleteNeedsConfirm, updatedRatesText } from "./event-texts"

vi.mock("@/lib/prisma", () => ({ prisma: {} }))
const { overbookedNotice } = await import("@/lib/stages/full-stages")

describe("cancellare con dei pagamenti", () => {
  it("la conferma vale per il numero che si è letto", () => {
    expect(deleteNeedsConfirm(0, undefined)).toBeNull()
    expect(deleteNeedsConfirm(2, 2)).toBeNull()
    expect(deleteNeedsConfirm(2, undefined)).toContain("Ci sono 2 pagamenti")
    // Uno arrivato mentre il riquadro era aperto
    expect(deleteNeedsConfirm(1, 0)).toContain("C'è 1 pagamento")
  })

  it("rate aggiornate", () => {
    expect(updatedRatesText(0)).toBeUndefined()
    expect(updatedRatesText(1)).toBe("1 rata aggiornata ai valori nuovi.")
  })
})

describe("allieva ripristinata", () => {
  it("avvisa solo se le iscritte superano i posti", () => {
    expect(overbookedNotice([{ title: "Hip hop", capacity: 2, enrolled: 2 }])).toBeNull()
    expect(overbookedNotice([{ title: "Hip hop", capacity: 1, enrolled: 2 }])).toContain(
      "«Hip hop» (2 iscritte per 1 posto)",
    )
  })
})

describe("modulo dello stage", () => {
  const values = {
    title: "Hip hop",
    date: new Date("2027-01-23"),
    startTime: "10:00",
    endTime: "12:00",
    capacity: 10,
    feeEur: 30,
    registrationOpen: true,
  }

  it("in modifica non tocca le iscrizioni aperte o chiuse", () => {
    expect(stageUpdateSchema.parse(values)).not.toHaveProperty("registrationOpen")
    expect(stageCreateSchema.parse(values).registrationOpen).toBe(true)
  })

  it("gli altri controlli valgono in creazione e in modifica", () => {
    for (const schema of [stageCreateSchema, stageUpdateSchema]) {
      expect(schema.safeParse({ ...values, endTime: "09:00" }).success).toBe(false)
      expect(
        schema.safeParse({ ...values, registrationDeadline: new Date("2027-02-01") }).success,
      ).toBe(false)
    }
  })
})
