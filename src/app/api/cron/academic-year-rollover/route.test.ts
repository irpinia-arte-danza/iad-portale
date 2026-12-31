import { beforeEach, describe, expect, it, vi } from "vitest"

const db = vi.hoisted(() => ({
  academicYear: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    updateMany: vi.fn(),
    update: vi.fn(),
  },
  user: { findFirst: vi.fn(async () => ({ id: "admin" })), findMany: vi.fn(async () => []) },
  auditLog: { create: vi.fn() },
  $transaction: vi.fn(async () => []),
}))
vi.mock("@/lib/prisma", () => ({ prisma: db }))
vi.mock("@/lib/resend/send-email", () => ({ sendEmail: vi.fn() }))
vi.mock("@/lib/fiscal-years", () => ({
  syncFiscalYears: vi.fn(async () => ({ action: "none" })),
}))

import { dateOnly } from "@/lib/utils/date-only"

import { GET } from "./route"

const year = (start: number, isCurrent: boolean) => ({
  id: `ay-${start}`,
  label: `${start}-${start + 1}`,
  startDate: dateOnly(start, 8, 1),
  isCurrent,
})

async function run() {
  const response = await GET(
    new Request("http://localhost/api/cron/academic-year-rollover", {
      headers: { authorization: "Bearer segreto" },
    }) as never,
  )
  return (await response.json()).academicYear
}

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "segreto")
  vi.spyOn(console, "error").mockImplementation(() => {})
  db.$transaction.mockClear()
})

describe("cambio anno di notte", () => {
  it("non rimette corrente un anno più vecchio di quello scelto a mano", async () => {
    db.academicYear.findMany.mockResolvedValue([year(2026, false)])
    db.academicYear.findFirst.mockResolvedValue(year(2027, true))
    expect(await run()).toEqual({
      action: "skipped",
      reason: "newer-year-already-current",
      current: "2027-2028",
    })
    expect(db.$transaction).not.toHaveBeenCalled()
  })

  it("va avanti quando comincia l'anno nuovo", async () => {
    db.academicYear.findMany.mockResolvedValue([year(2027, false)])
    db.academicYear.findFirst.mockResolvedValue(year(2026, true))
    expect(await run()).toMatchObject({ action: "promoted", label: "2027-2028" })
    expect(db.$transaction).toHaveBeenCalledOnce()
  })
})
