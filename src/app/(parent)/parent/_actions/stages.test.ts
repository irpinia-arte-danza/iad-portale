import { beforeEach, describe, expect, it, vi } from "vitest"

const h = vi.hoisted(() => ({
  stage: {} as Record<string, unknown>,
  athletes: [] as { id: string; dateOfBirth: Date }[],
  enrollments: [] as unknown[],
  // Il filtro vero delle query: età e id
  find: async ({
    where,
  }: {
    where: { dateOfBirth?: { gt: Date }; id?: { in: string[] } }
  }) =>
    h.athletes.filter(
      (a) =>
        (!where.dateOfBirth || a.dateOfBirth > where.dateOfBirth.gt) &&
        (!where.id || where.id.in.includes(a.id)),
    ),
  enroll: vi.fn(async () => ({ ok: true, enrollmentId: "e" })),
}))
vi.mock("server-only", () => ({}))
vi.mock("@/lib/prisma", () => ({
  prisma: {
    stage: { findMany: async () => [h.stage] },
    athlete: { findMany: h.find },
    stageEnrollment: { findMany: async () => h.enrollments },
  },
}))

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/auth/require-portal-access", () => ({
  requirePortalAccess: async () => ({
    scope: { kind: "parent", parentId: "p" },
    userId: "u",
  }),
}))
vi.mock("@/lib/stages/enroll-athlete", () => ({ enrollAthleteCore: h.enroll }))

import { parentEnrollAthletesInStage } from "./stage-actions"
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

  // Audit M8: spuntando anche la maggiorenne l'invio era rifiutato per tutte
  it("maggiorenne e minorenne: in elenco c'è solo la minorenne, e si iscrive", async () => {
    const GIULIA = "7f0c1c1e-3f0e-4c57-9d0e-0a3f0f7d9a01"
    const SARA = "7f0c1c1e-3f0e-4c57-9d0e-0a3f0f7d9a02"
    const STAGE = "7f0c1c1e-3f0e-4c57-9d0e-0a3f0f7d9a03"
    h.athletes = [athlete(GIULIA, 20), athlete(SARA, 8)]
    const [stage] = await listStagesForPortal(scope)
    const athleteIds = stage.myAthletes.map((a) => a.id)
    expect(athleteIds).toEqual([SARA])

    expect(
      await parentEnrollAthletesInStage({ stageId: STAGE, athleteIds }),
    ).toEqual({ ok: true, data: { enrolled: 1, failed: [] } })
    expect(h.enroll).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ athleteId: SARA }),
    )
  })

  it("solo una maggiorenne, iscritta o no: al genitore non compare", async () => {
    h.athletes = [athlete("Giulia", 20)]
    expect(await listStagesForPortal(scope)).toEqual([])
    h.enrollments = [enrollment("Giulia")]
    expect(await listStagesForPortal(scope)).toEqual([])
  })
})
