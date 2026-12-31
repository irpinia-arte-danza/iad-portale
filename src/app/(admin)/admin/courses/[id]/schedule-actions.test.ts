import { beforeEach, describe, expect, it, vi } from "vitest"

const db = vi.hoisted(() => {
  const tx = {
    courseSchedule: { updateMany: vi.fn(), create: vi.fn(), findUnique: vi.fn() },
    lesson: { findFirst: vi.fn() },
    auditLog: { create: vi.fn() },
  }
  return { ...tx, $transaction: vi.fn((fn: (t: typeof tx) => unknown) => fn(tx)) }
})
vi.mock("@/lib/prisma", () => ({ prisma: db }))
vi.mock("@/lib/auth/require-admin", () => ({
  requireAdmin: vi.fn(async () => ({ userId: "admin" })),
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))

import { dateOnly } from "@/lib/utils/date-only"

import { changeScheduleFrom } from "./schedule-actions"

const ID = "00000000-0000-4000-8000-000000000001"
const tuesday = {
  courseId: "00000000-0000-4000-8000-000000000002",
  dayOfWeek: 2,
  startTime: "16:30",
  endTime: "17:30",
  location: null,
  validFrom: dateOnly(2026, 8, 7),
  validTo: null as Date | null,
}
const thursday = { dayOfWeek: 4, startTime: "16:30", endTime: "17:30", location: "" }
const JAN = (day: number) => dateOnly(2027, 0, day)

beforeEach(() => {
  vi.clearAllMocks()
  db.courseSchedule.findUnique.mockResolvedValue(tuesday)
  db.courseSchedule.updateMany.mockResolvedValue({ count: 1 })
  db.courseSchedule.create.mockResolvedValue({ id: "nuovo" })
  db.lesson.findFirst.mockResolvedValue(null)
})

describe("changeScheduleFrom", () => {
  it("chiude il vecchio al giorno prima e crea il nuovo da quel giorno", async () => {
    expect(await changeScheduleFrom(ID, { ...thursday, from: JAN(12) })).toEqual({
      ok: true,
      data: { id: "nuovo" },
    })
    expect(db.courseSchedule.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { validTo: JAN(11) } }),
    )
    expect(db.courseSchedule.create.mock.calls[0][0].data).toMatchObject({
      dayOfWeek: 4,
      validFrom: JAN(12),
      validTo: null,
    })
  })

  it("il nuovo finisce quando finiva il vecchio", async () => {
    const end = dateOnly(2027, 5, 30)
    db.courseSchedule.findUnique.mockResolvedValue({ ...tuesday, validTo: end })
    await changeScheduleFrom(ID, { ...thursday, from: JAN(12) })
    expect(db.courseSchedule.create.mock.calls[0][0].data.validTo).toEqual(end)
  })

  it("due invii insieme: il secondo non crea un altro orario", async () => {
    db.courseSchedule.updateMany.mockResolvedValue({ count: 0 })
    expect((await changeScheduleFrom(ID, { ...thursday, from: JAN(12) })).ok).toBe(false)
    expect(db.courseSchedule.create).not.toHaveBeenCalled()
  })

  it.each([
    ["dal primo giorno", { ...thursday, from: tuesday.validFrom }],
    ["senza cambiare niente", { ...thursday, dayOfWeek: 2, from: JAN(12) }],
  ])("rifiuta %s", async (_name, values) => {
    expect((await changeScheduleFrom(ID, values)).ok).toBe(false)
    expect(db.$transaction).not.toHaveBeenCalled()
  })

  it("rifiuta se dopo quella data c'è già una lezione, e dice quale", async () => {
    db.lesson.findFirst.mockResolvedValue({ date: JAN(19) })
    const result = await changeScheduleFrom(ID, { ...thursday, from: JAN(12) })
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining("19/01/2027") })
  })
})
