import { beforeEach, describe, expect, it, vi } from "vitest"

const h = vi.hoisted(() => ({
  stage: {} as Record<string, unknown>,
  athletes: [] as unknown[],
  enrollments: [] as unknown[],
}))
vi.mock("server-only", () => ({}))
vi.mock("@/lib/prisma", () => ({
  prisma: {
    stage: { findMany: async () => [h.stage] },
    athlete: { findMany: async () => h.athletes },
    stageEnrollment: { findMany: async () => h.enrollments },
  },
}))

import { countOpenStagesForPortal, listStagesForPortal } from "./stages"

const DAY = 24 * 60 * 60 * 1000
const days = (n: number) => new Date(Date.now() + n * DAY)
const scope = { kind: "parent", parentId: "p" } as const
const athlete = (id: string, age: number) => ({
  id,
  firstName: id,
  lastName: "Basile",
  dateOfBirth: days(-age * 365.25 - 10),
})
const enrollment = (athleteId: string) => ({
  id: `e-${athleteId}`,
  stageId: "s",
  athleteId,
  paid: false,
  paymentSchedule: { amountCents: 3000, dueDate: days(10), status: "DUE" },
})

describe("stage dopo l'iscrizione", () => {
  beforeEach(() => {
    h.stage = {
      id: "s",
      title: "Stage",
      date: days(20),
      feeCents: 3000,
      capacity: 25,
      registrationDeadline: days(10),
      registrationOpen: true,
      _count: { enrollments: 2 },
    }
    h.athletes = [athlete("Ludovica", 10), athlete("Sara", 8)]
    h.enrollments = []
  })

  it("tutte iscritte: resta, con la rata, ma non conta fra gli aperti", async () => {
    h.enrollments = [enrollment("Ludovica"), enrollment("Sara")]
    const [stage] = await listStagesForPortal(scope)
    expect(stage.openForEnrollment).toBe(false)
    expect(stage.myAthletes.map((a) => [a.firstName, a.due?.amountCents])).toEqual([
      ["Ludovica", 3000],
      ["Sara", 3000],
    ])
    expect(await countOpenStagesForPortal(scope)).toBe(0)
  })

  it("iscrizioni chiuse: resta solo se una figlia è iscritta", async () => {
    h.stage.registrationDeadline = days(-3)
    expect(await listStagesForPortal(scope)).toEqual([])
    h.enrollments = [enrollment("Sara")]
    const [stage] = await listStagesForPortal(scope)
    expect(stage).toMatchObject({ registrationClosed: true, deadlinePassed: true })
  })

  it("figlia maggiorenne iscritta: al genitore non compare", async () => {
    h.athletes = [athlete("Giulia", 20)]
    h.enrollments = [enrollment("Giulia")]
    expect(await listStagesForPortal(scope)).toEqual([])

    // Con una sorella ancora da iscrivere si legge il nome, come prima
    h.athletes = [athlete("Giulia", 20), athlete("Sara", 8)]
    const [stage] = await listStagesForPortal(scope)
    expect(stage.myAthletes.map((a) => [a.firstName, a.due])).toEqual([
      ["Giulia", null],
      ["Sara", null],
    ])

    // Iscritta anche la sorella: la maggiorenne sparisce, la sorella resta
    h.enrollments = [enrollment("Giulia"), enrollment("Sara")]
    const [after] = await listStagesForPortal(scope)
    expect(after.myAthletes.map((a) => a.firstName)).toEqual(["Sara"])
  })
})
