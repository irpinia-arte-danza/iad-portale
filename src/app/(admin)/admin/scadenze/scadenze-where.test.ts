import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

// 3 gennaio 2027: le rate del 10 non sono in ritardo. Menu, dashboard ed
// elenco leggono lo stesso predicato.

const calls = vi.hoisted(() => ({
  emails: [] as { paymentScheduleId: string; sentAt: Date }[],
  chats: [] as { entityId: string; createdAt: Date }[],
  aggregates: [] as unknown[],
}))

vi.mock("@/lib/auth/require-admin", () => ({
  requireAdmin: async () => ({ userId: "admin" }),
}))
vi.mock("@/lib/queries/active-schedule-filter", () => ({
  withActiveCourseOrAssociationScheduleFilter: (where: unknown) => where,
}))
vi.mock("@/lib/prisma", () => ({
  prisma: {
    emailLog: { findMany: async () => calls.emails },
    auditLog: { findMany: async () => calls.chats },
    paymentSchedule: {
      aggregate: async ({ where }: { where: unknown }) => {
        calls.aggregates.push(where)
        return { _count: 0, _sum: { amountCents: null } }
      },
    },
  },
}))

const { getScadenzeCounts, scadenzeWhere } = await import("./queries")

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-03T09:00:00Z") })
})
afterAll(() => {
  vi.useRealTimers()
})
beforeEach(() => {
  calls.emails = []
  calls.chats = []
  calls.aggregates = []
})

const base = (where: unknown) => (where as { AND: Record<string, unknown>[] }).AND[0]
const today = new Date("2027-01-03T00:00:00Z")

describe("filtri di Scadenze", () => {
  it("in ritardo: prima di oggi; in scadenza: da oggi a sette giorni", () => {
    expect(base(scadenzeWhere({ stato: "IN_RITARDO" })).dueDate).toEqual({ lt: today })
    expect(base(scadenzeWhere({ stato: "IN_SCADENZA_7GG" })).dueDate).toEqual({
      gte: today,
      lte: new Date("2027-01-10T00:00:00Z"),
    })
  })

  it("non sollecitate: in ritardo, meno chi ha avuto email o WhatsApp da meno di 7 giorni", async () => {
    calls.emails = [
      { paymentScheduleId: "email-ieri", sentAt: new Date("2027-01-02T10:00:00Z") },
      { paymentScheduleId: "email-7-giorni-fa", sentAt: new Date("2026-12-27T20:00:00Z") },
    ]
    calls.chats = [{ entityId: "chat-6-giorni-fa", createdAt: new Date("2026-12-28T08:00:00Z") }]
    const counts = await getScadenzeCounts({})
    const index = counts.findIndex((c) => c.stato === "NON_SOLLECITATE")
    expect(base(calls.aggregates[index])).toMatchObject({
      dueDate: { lt: today },
      id: { notIn: ["email-ieri", "chat-6-giorni-fa"] },
    })
  })

  it("senza l'elenco delle sollecitate non finge di filtrare", () => {
    expect(() => scadenzeWhere({ stato: "NON_SOLLECITATE" })).toThrow()
  })
})
