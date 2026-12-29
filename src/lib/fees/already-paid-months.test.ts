import { describe, expect, it } from "vitest"

import { dateOnly } from "@/lib/utils/date-only"

import { alreadyPaidMonths, alreadyPaidWaiverReason, paidMonths } from "./already-paid-months"

const range = { firstDueDate: dateOnly(2026, 10, 10), lastDueDate: dateOnly(2027, 5, 10) }

function enrollment(name: string, withdrawn: boolean, months: number[], status: "PAID" | "DUE" = "PAID") {
  return {
    withdrawalDate: withdrawn ? dateOnly(2026, 10, 17) : null,
    course: { name },
    paymentSchedules: months.map((m) => ({
      feeType: "MONTHLY" as const,
      status,
      dueDate: dateOnly(2026, m, 10),
      amountCents: 4000,
    })),
  }
}

describe("mesi già pagati su un altro corso", () => {
  it("cambio di corso a novembre: solo novembre, settembre e ottobre sono prima", () => {
    const found = alreadyPaidMonths({ paid: paidMonths([enrollment("Classico", true, [8, 9, 10])]), ...range })
    expect(found.map((p) => p.month)).toEqual(["2026-11"])
    expect(found[0].withdrawn).toBe(true)
    expect(alreadyPaidWaiverReason(found[0])).toBe("già pagata su Classico")
  })

  it("rate non pagate: niente da segnalare", () => {
    expect(alreadyPaidMonths({ paid: paidMonths([enrollment("Classico", true, [10], "DUE")]), ...range })).toEqual([])
  })

  it("corso ancora frequentato: si segnala, ma non è un ritiro", () => {
    const found = alreadyPaidMonths({ paid: paidMonths([enrollment("Hip Hop", false, [10])]), ...range })
    expect(found).toMatchObject([{ month: "2026-11", withdrawn: false }])
  })

  it("se c'è un corso ritirato conta solo quello", () => {
    const paid = paidMonths([enrollment("Hip Hop", false, [10, 11]), enrollment("Classico", true, [10])])
    expect(alreadyPaidMonths({ paid, ...range })).toMatchObject([{ month: "2026-11", courseName: "Classico" }])
  })
})
