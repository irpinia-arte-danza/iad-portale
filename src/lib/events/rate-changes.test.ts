import type { Prisma } from "@prisma/client"
import { describe, expect, it, vi } from "vitest"

import { dateOnly } from "@/lib/utils/date-only"

vi.mock("@/lib/prisma", () => ({ prisma: {} }))

const {
  applyRateUpdates,
  rateChangeQuestion,
  showcaseDetails,
  showcaseRateUpdate,
  stageDetails,
  stageRateUpdate,
} = await import("./rate-changes")

const JAN = dateOnly(2027, 0, 31)
const APR = dateOnly(2027, 3, 30)
const MAR = dateOnly(2027, 2, 15)

const before = {
  firstInstallmentCents: 4000,
  secondInstallmentCents: 6000,
  firstDeadline: JAN,
  secondDeadline: APR,
}
const deposit = {
  id: "r1",
  feeType: "SHOWCASE_1",
  paymentMode: "SPLIT" as const,
  amountCents: 4000,
  dueDate: JAN,
}

describe("saggio", () => {
  it("caparra cambiata: segue la caparra, non il saldo", () => {
    const after = { ...before, firstInstallmentCents: 4500 }
    expect(showcaseRateUpdate(deposit, before, after)).toMatchObject({
      newAmountCents: 4500,
    })
    const balance = { ...deposit, feeType: "SHOWCASE_2", amountCents: 6000, dueDate: APR }
    expect(showcaseRateUpdate(balance, before, after)).toBeNull()
    expect(showcaseDetails(before, after)).toHaveLength(1)
  })

  it("contributo unico: vale il totale", () => {
    const single = { ...deposit, paymentMode: "SINGLE" as const, amountCents: 10000 }
    expect(
      showcaseRateUpdate(single, before, { ...before, secondInstallmentCents: 7000 }),
    ).toMatchObject({ newAmountCents: 11000 })
    // Stesso totale diviso in un altro modo
    const split = { ...before, firstInstallmentCents: 5000, secondInstallmentCents: 5000 }
    expect(showcaseRateUpdate(single, before, split)).toBeNull()
  })

  it("importo ritoccato a mano: segue solo la data", () => {
    const after = { ...before, firstInstallmentCents: 4500, firstDeadline: MAR }
    const update = showcaseRateUpdate({ ...deposit, amountCents: 2000 }, before, after)
    expect(update).toMatchObject({ newDueDate: MAR })
    expect(update?.newAmountCents).toBeUndefined()
  })

  it("costume: segue la scadenza della caparra, mai gli importi", () => {
    const costume = { ...deposit, feeType: "COSTUME", paymentMode: null }
    expect(
      showcaseRateUpdate(costume, before, { ...before, firstInstallmentCents: 9900 }),
    ).toBeNull()
    expect(
      showcaseRateUpdate(costume, before, { ...before, firstDeadline: MAR }),
    ).toMatchObject({ newDueDate: MAR })
  })
})

describe("stage", () => {
  const terms = {
    feeCents: 3000,
    date: dateOnly(2027, 0, 23),
    registrationDeadline: null as Date | null,
  }
  const today = dateOnly(2026, 11, 31)
  const rate = {
    id: "s1",
    amountCents: 3000,
    dueDate: dateOnly(2027, 0, 16),
    createdAt: new Date("2026-12-10T09:00:00Z"),
  }

  it("contributo cambiato", () => {
    expect(stageRateUpdate(rate, terms, { ...terms, feeCents: 3500 }, today)).toEqual({
      id: "s1",
      amountCents: 3000,
      dueDate: rate.dueDate,
      newAmountCents: 3500,
    })
  })

  it("stage spostato: la scadenza lo segue, mai nel passato", () => {
    const later = { ...terms, date: dateOnly(2027, 1, 20) }
    expect(stageRateUpdate(rate, terms, later, today)?.newDueDate).toEqual(
      dateOnly(2027, 1, 13),
    )
    const sooner = { ...terms, date: dateOnly(2027, 0, 2) }
    expect(stageRateUpdate(rate, terms, sooner, today)?.newDueDate).toEqual(today)
  })

  it("iscritta all'ultimo: la sua scadenza era il giorno dell'iscrizione", () => {
    const late = {
      ...rate,
      dueDate: dateOnly(2027, 0, 20),
      createdAt: new Date("2027-01-20T09:00:00Z"),
    }
    const later = { ...terms, date: dateOnly(2027, 1, 20) }
    expect(stageRateUpdate(late, terms, later, today)?.newDueDate).toEqual(
      dateOnly(2027, 1, 13),
    )
  })

  it("titolo o orario cambiati: nessuna rata", () => {
    expect(stageRateUpdate(rate, terms, { ...terms }, today)).toBeNull()
    expect(stageDetails(terms, { ...terms })).toEqual([])
  })
})

describe("la domanda", () => {
  const update = { id: "a", amountCents: 4000, dueDate: JAN, newAmountCents: 4500 }

  it("dice quante sono; predefinito: non toccarle", () => {
    const question = rateChangeQuestion(
      [update, { ...update, id: "b" }, { ...update, id: "c" }],
      showcaseDetails(before, { ...before, firstInstallmentCents: 4500 }),
    )
    expect(question?.title).toBe("3 rate non pagate hanno ancora i valori vecchi")
    expect(question?.keepText).toContain("Restano con importo e scadenza di prima")
    expect(question?.updateText).not.toBeNull()
    expect(rateChangeQuestion([], [])).toBeNull()
  })

  it("importo a zero: si possono solo lasciare", () => {
    expect(rateChangeQuestion([{ ...update, newAmountCents: 0 }], [])?.updateText).toBeNull()
  })
})

describe("l'aggiornamento", () => {
  const updates = [
    { id: "a", amountCents: 4000, dueDate: JAN, newAmountCents: 4500 },
    { id: "b", amountCents: 4000, dueDate: JAN, newAmountCents: 4500 },
    { id: "c", amountCents: 6000, dueDate: APR, newDueDate: MAR },
  ]
  function fakeTx() {
    const updateMany = vi.fn(async ({ where }: { where: { id: { in: string[] } } }) => ({
      count: where.id.in.length,
    }))
    return {
      updateMany,
      tx: { paymentSchedule: { updateMany } } as unknown as Prisma.TransactionClient,
    }
  }

  it("senza scelta, o con «non toccarle», non scrive", async () => {
    const { tx, updateMany } = fakeTx()
    expect(await applyRateUpdates(tx, updates, undefined)).toBe(0)
    expect(await applyRateUpdates(tx, updates, { mode: "KEEP" })).toBe(0)
    expect(updateMany).not.toHaveBeenCalled()
  })

  it("scrive solo rate ancora non pagate e ferme ai valori di prima", async () => {
    const { tx, updateMany } = fakeTx()
    expect(await applyRateUpdates(tx, updates, { mode: "UPDATE" })).toBe(3)
    expect(updateMany).toHaveBeenCalledTimes(2)
    expect(updateMany.mock.calls[0][0]).toMatchObject({
      where: { id: { in: ["a", "b"] }, paymentId: null, amountCents: 4000, dueDate: JAN },
      data: { amountCents: 4500 },
    })
  })
})
