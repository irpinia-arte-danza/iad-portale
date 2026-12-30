import type { FeeType } from "@prisma/client"
import { describe, expect, it } from "vitest"

import { paymentCreateSchema } from "@/lib/schemas/payment"

import {
  defaultPayerId,
  missingToCollect,
  notesArePrinted,
  overdueToCollect,
  schedulesInView,
} from "./collection-form"

const TODAY = new Date("2026-12-30T09:00:00Z")
const s = (id: string, due: string, feeType: FeeType = "MONTHLY", category = "ORDINARY") => ({
  id,
  feeType,
  dueDate: new Date(due),
  amountCents: 4000,
  category,
})
const ids = (list: { id: string }[]) => list.map((x) => x.id)

const months = [
  s("nov", "2026-11-10"),
  s("dic", "2026-12-10"),
  s("gen", "2027-01-10"),
  s("feb", "2027-02-10"),
  s("mar", "2027-03-10"),
]

describe("cosa è già spuntato", () => {
  it("i mesi in ritardo, e solo quelli", () => {
    expect(ids(overdueToCollect(months, TODAY))).toEqual(["nov", "dic"])
  })

  it("scade oggi: non è in ritardo", () => {
    expect(overdueToCollect([s("oggi", "2026-12-30")], TODAY)).toEqual([])
  })

  it("saggio e mesi in ritardo insieme: numerazioni diverse, si parte dai mesi", () => {
    const showcase = s("saggio", "2026-11-01", "SHOWCASE_1", "SHOWCASE")
    expect(ids(overdueToCollect([showcase, ...months], TODAY))).toEqual(["nov", "dic"])
    expect(ids(overdueToCollect([showcase], TODAY))).toEqual(["saggio"])
  })
})

describe("cosa si vede", () => {
  it("i ritardi e il prossimo mese", () => {
    expect(ids(schedulesInView(months, [], TODAY))).toEqual(["nov", "dic", "gen"])
  })

  it("due corsi: il prossimo mese sono due righe", () => {
    const two = [...months, s("gen-2", "2027-01-10")]
    expect(ids(schedulesInView(two, [], TODAY))).toEqual(["nov", "dic", "gen", "gen-2"])
  })

  it("uno stage prima non nasconde il mese; un mese spuntato resta in vista", () => {
    const list = [s("stage", "2027-01-05", "STAGE"), ...months]
    expect(ids(schedulesInView(list, ["mar"], TODAY))).toEqual([
      "stage",
      "nov",
      "dic",
      "gen",
      "mar",
    ])
  })
})

describe("chi paga", () => {
  const rel = (id: string, isPrimaryPayer = false) => ({ isPrimaryPayer, parent: { id } })
  it("quello segnato; da solo, lui; più d'uno e nessuno segnato, si sceglie", () => {
    expect(defaultPayerId([rel("a"), rel("b", true)])).toBe("b")
    expect(defaultPayerId([rel("a")])).toBe("a")
    expect(defaultPayerId([rel("a"), rel("b")])).toBe("")
    expect(defaultPayerId([])).toBe("")
  })
})

describe("cosa manca per registrare", () => {
  const base = {
    athleteId: "a",
    paymentScheduleIds: ["dic"],
    feeType: "MONTHLY" as FeeType,
    amountEur: 40,
    method: "CASH" as const,
    paymentDate: TODAY,
  }
  it("niente, se c'è tutto", () => {
    expect(missingToCollect(base)).toEqual([])
  })
  it("il metodo", () => {
    expect(missingToCollect({ ...base, method: undefined })).toEqual(["il metodo di pagamento"])
  })
  it("nessun mese spuntato: l'importo da solo non basta", () => {
    expect(missingToCollect({ ...base, paymentScheduleIds: [] })[0]).toContain(
      "Non è un contributo in elenco",
    )
  })
  it("pagamento libero: descrizione obbligatoria solo con causale Altro", () => {
    const free = { ...base, paymentScheduleIds: [], freePayment: true }
    expect(missingToCollect({ ...free, feeType: "OTHER", notes: " " })).toEqual(["la descrizione"])
    expect(missingToCollect({ ...free, feeType: "OTHER", notes: "Body" })).toEqual([])
    expect(missingToCollect({ ...free, feeType: "TRIAL_LESSON" })).toEqual([])
  })
})

describe("il server applica la stessa regola", () => {
  const id = "7f0c1c1e-3f0e-4c57-9d0e-0a3f0f7d9a01"
  const values = {
    idempotencyKey: id,
    athleteId: id,
    paymentScheduleIds: [] as string[],
    feeType: "OTHER",
    method: "CASH",
    amountEur: 40,
    paymentDate: new Date("2026-01-10"),
  }
  const ok = (over: object) => paymentCreateSchema.safeParse({ ...values, ...over }).success

  it("senza mesi serve la scelta esplicita, e con Altro la descrizione", () => {
    expect(ok({})).toBe(false)
    expect(ok({ freePayment: true })).toBe(false)
    expect(ok({ freePayment: true, notes: "Body" })).toBe(true)
    expect(ok({ freePayment: true, feeType: "TRIAL_LESSON" })).toBe(true)
    expect(ok({ paymentScheduleIds: [id] })).toBe(true)
  })
})

it("la nota si stampa solo per un pagamento libero", () => {
  expect(notesArePrinted({ feeType: "OTHER", scheduleCount: 0 })).toBe(true)
  expect(notesArePrinted({ feeType: "OTHER", scheduleCount: 1 })).toBe(false)
  expect(notesArePrinted({ feeType: "ASSOCIATION", scheduleCount: 0 })).toBe(false)
})
