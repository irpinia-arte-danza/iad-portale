import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/prisma", () => ({ prisma: {} }))

import { dateOnly } from "@/lib/utils/date-only"

import { applyCourseFeeToRates, courseFeeQuestion } from "./course-fee-change"

const DAY = (month: number) => dateOnly(2027, month, 10)
const plain = (text: string | null | undefined) => text?.replace(/\u00a0/g, " ")

describe("courseFeeQuestion", () => {
  it("conta le rate e le divide per mese, in ordine", () => {
    const q = courseFeeQuestion([DAY(1), DAY(0), DAY(1)], 4000, 4500)
    expect(plain(q?.title)).toBe("3 rate non pagate sono ancora da 40,00 €")
    expect(q?.months).toEqual([
      { key: "2027-01", label: "Gennaio 2027", count: 1 },
      { key: "2027-02", label: "Febbraio 2027", count: 2 },
    ])
    expect(plain(q?.updateText)).toContain("45,00 €")
  })

  it("propone il prossimo mese, non le rate in ritardo", () => {
    const q = (today: Date) =>
      courseFeeQuestion([dateOnly(2026, 11, 10), DAY(0), DAY(1), DAY(2)], 4000, 4500, today)
    expect(q(DAY(0))?.defaultMonth).toBe("2027-02")
    expect(q(dateOnly(2027, 6, 1))?.defaultMonth).toBe("2027-03")
  })

  it("nessuna rata, nessuna domanda", () => {
    expect(courseFeeQuestion([], 4000, 4500)).toBeNull()
  })

  it("corso che diventa gratuito: le rate non si portano a zero", () => {
    expect(courseFeeQuestion([DAY(1)], 4000, 0)?.updateText).toBeNull()
  })
})

describe("applyCourseFeeToRates", () => {
  const run = async (from?: string) => {
    const updateManyAndReturn = vi.fn(async () => [{ id: "r1", dueDate: DAY(1) }])
    const createMany = vi.fn(async () => ({ count: 1 }))
    const tx = { paymentSchedule: { updateManyAndReturn }, auditLog: { createMany } }
    const count = await applyCourseFeeToRates(tx as never, {
      courseId: "c1",
      oldFeeCents: 4000,
      newFeeCents: 4500,
      from,
      userId: "u1",
    })
    return { count, where: updateManyAndReturn.mock.calls[0]?.at(0) as never, createMany }
  }

  it("da febbraio: solo rate non pagate all'importo vecchio, dal 1° febbraio", async () => {
    const { count, where, createMany } = await run("2027-02")
    expect(count).toBe(1)
    expect(where).toMatchObject({
      where: {
        amountCents: 4000,
        paymentId: null,
        deletedAt: null,
        status: { in: ["DUE", "OVERDUE"] },
        dueDate: { gte: dateOnly(2027, 1, 1) },
        courseEnrollment: { courseId: "c1", withdrawalDate: null },
      },
      data: { amountCents: 4500 },
    })
    expect(createMany).toHaveBeenCalledOnce()
  })
})
