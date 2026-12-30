import { Prisma } from "@prisma/client"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { PaymentCreateValues } from "@/lib/schemas/payment"

// Un database finto con le due regole che contano qui: la chiave è unica e
// una scadenza si chiude una volta sola. Le letture lasciano passare gli altri
// invii, come succede davvero.

type Row = Record<string, unknown>
const db = vi.hoisted(() => ({
  payments: [] as Record<string, unknown>[],
  schedules: [] as Record<string, unknown>[],
  // Quando c'è, un invio si ferma dopo aver letto le scadenze
  afterScheduleRead: null as null | (() => Promise<void>),
  // Lo stesso, dopo aver cercato la chiave
  afterKeyCheck: null as null | (() => Promise<void>),
}))

vi.mock("@/lib/fiscal-years", () => ({
  fiscalYearForDate: async () => ({ id: "fy" }),
}))
vi.mock("@/lib/receipts/issue-receipt", () => ({ cancelReceiptForPayment: vi.fn() }))
vi.mock("@/lib/prisma", () => {
  const payment = {
    findUnique: async ({ where }: { where: { idempotencyKey: string } }) => {
      const row = db.payments.find((p) => p.idempotencyKey === where.idempotencyKey)
      if (!row) {
        await db.afterKeyCheck?.()
        return null
      }
      return {
        ...row,
        athlete: { firstName: "Ludovica", lastName: "Basile" },
        paymentSchedules: db.schedules.filter((s) => s.paymentId === row.id),
      }
    },
    create: async ({ data }: { data: Row }) => {
      await Promise.resolve()
      if (db.payments.some((p) => p.idempotencyKey === data.idempotencyKey)) {
        throw new Prisma.PrismaClientKnownRequestError("unique", {
          code: "P2002",
          clientVersion: "test",
        })
      }
      const row = { deletedAt: null, id: `payment-${db.payments.length + 1}`, ...data }
      db.payments.push(row)
      return row
    },
  }
  const paymentSchedule = {
    findFirst: async () => null,
    findMany: async ({ where }: { where: { id: { in: string[] }; status?: string } }) => {
      const rows = db.schedules
        .filter(
          (s) =>
            where.id.in.includes(s.id as string) &&
            (!where.status || s.status === where.status),
        )
        .map((s) => ({ ...s }))
      await db.afterScheduleRead?.()
      return rows
    },
    updateMany: async ({ where, data }: { where: Row & { id: unknown }; data: Row }) => {
      const ids = typeof where.id === "string" ? [where.id] : (where.id as { in: string[] }).in
      const rows = db.schedules.filter(
        (s) => ids.includes(s.id as string) && s.paymentId === where.paymentId,
      )
      rows.forEach((s) => Object.assign(s, data))
      return { count: rows.length }
    },
  }
  const client = {
    payment,
    paymentSchedule,
    auditLog: { create: async () => ({}) },
    academicYear: { findFirst: async () => ({ id: "ay", label: "2026-2027" }) },
    athlete: { findUnique: async ({ where }: { where: { id: string } }) => ({ id: where.id }) },
    athleteParent: { findFirst: async () => ({ id: "rel" }) },
    $transaction: async (run: (tx: unknown) => unknown) => run(client),
  }
  return { prisma: client }
})

import { registerPaymentCore } from "./register-payment"

const ACTOR = { userId: "admin" }
const schedule = (id: string, over: Row = {}): Row => ({
  id,
  feeType: "MONTHLY",
  status: "DUE",
  amountCents: 4000,
  dueDate: new Date("2026-12-10"),
  paymentId: null,
  athleteId: null,
  courseEnrollmentId: "enr",
  courseEnrollment: {
    athleteId: "ath",
    monthlyFeeCents: 4000,
    course: { name: "Classico", monthlyFeeCents: 4000 },
  },
  stageEnrollmentId: null,
  stageEnrollment: null,
  showcaseParticipationId: null,
  showcaseParticipation: null,
  costumeAssignmentId: null,
  costumeAssignment: null,
  academicYear: { label: "2026-2027" },
  ...over,
})

const values = (over: Partial<PaymentCreateValues> = {}): PaymentCreateValues => ({
  idempotencyKey: "key-1",
  athleteId: "ath",
  parentId: "",
  paymentScheduleIds: ["dic"],
  scheduleAmountsEur: { dic: 40 },
  feeType: "MONTHLY",
  method: "CASH",
  amountEur: 40,
  paymentDate: new Date("2026-12-30T09:00:00Z"),
  notes: "",
  ...over,
})

beforeEach(() => {
  db.payments = []
  db.schedules = [schedule("dic"), schedule("gen")]
  db.afterScheduleRead = null
  db.afterKeyCheck = null
})

const paidIds = () => db.schedules.filter((s) => s.status === "PAID").map((s) => s.id)

describe("incasso ripetuto con la stessa chiave", () => {
  it("due invii insieme: una riga, una scadenza chiusa, lo stesso pagamento a tutti e due", async () => {
    // Tutti e due leggono la scadenza ancora aperta: decide l'indice unico
    let arrived = 0
    let open!: () => void
    const both = new Promise<void>((r) => (open = r))
    db.afterScheduleRead = async () => {
      if (++arrived === 2) open()
      await both
    }
    const results = await Promise.all([
      registerPaymentCore(values(), ACTOR),
      registerPaymentCore(values(), ACTOR),
    ])
    expect(results).toEqual([
      { ok: true, paymentId: "payment-1", warnings: [] },
      { ok: true, paymentId: "payment-1", warnings: [] },
    ])
    expect(db.payments).toHaveLength(1)
    expect(paidIds()).toEqual(["dic"])
  })

  it("il primo finisce mentre il secondo parte: non dice «già pagata»", async () => {
    // Il secondo ha cercato la chiave prima che il primo salvasse, e legge le
    // scadenze dopo
    let resume!: () => void
    db.afterKeyCheck = () => new Promise((r) => (resume = r))
    const second = registerPaymentCore(values(), ACTOR)
    db.afterKeyCheck = null
    const first = await registerPaymentCore(values(), ACTOR)
    expect(paidIds()).toEqual(["dic"])
    resume()
    expect(await second).toEqual(first)
    expect(db.payments).toHaveLength(1)
  })

  it("secondo tentativo identico: il pagamento di prima, niente di nuovo", async () => {
    await registerPaymentCore(values(), ACTOR)
    expect(await registerPaymentCore(values(), ACTOR)).toEqual({
      ok: true,
      paymentId: "payment-1",
      warnings: [],
    })
    expect(db.payments).toHaveLength(1)
  })

  it.each<[string, Partial<PaymentCreateValues>]>([
    ["importo", { amountEur: 30, scheduleAmountsEur: { dic: 30 } }],
    ["scadenza", { paymentScheduleIds: ["gen"], scheduleAmountsEur: { gen: 40 } }],
    ["una scadenza in più", { paymentScheduleIds: ["dic", "gen"], amountEur: 80 }],
    ["metodo", { method: "TRANSFER" }],
    ["data", { paymentDate: new Date("2026-12-29T09:00:00Z") }],
    ["pagante", { parentId: "parent" }],
    ["note", { notes: "acconto" }],
    ["allieva", { athleteId: "altra", paymentScheduleIds: [] }],
  ])("dati cambiati (%s): avvisa con il pagamento che c'è, non scrive", async (_, over) => {
    await registerPaymentCore(values(), ACTOR)
    const result = await registerPaymentCore(values(over), ACTOR)
    expect(result).toMatchObject({ ok: false, existingPaymentId: "payment-1" })
    expect(!result.ok && result.error).toContain("Basile Ludovica")
    expect(db.payments).toHaveLength(1)
    expect(paidIds()).toEqual(["dic"])
  })

  it("pagamento libero: due consegne vere, con due chiavi, restano due", async () => {
    const free = { paymentScheduleIds: [], feeType: "OTHER" as const }
    await registerPaymentCore(values(free), ACTOR)
    await registerPaymentCore(values(free), ACTOR)
    await registerPaymentCore(values({ ...free, idempotencyKey: "key-2" }), ACTOR)
    expect(db.payments).toHaveLength(2)
  })

  it("stornato nel frattempo: lo dice, non lo dà per incassato", async () => {
    await registerPaymentCore(values(), ACTOR)
    db.payments[0].status = "REVERSED"
    const result = await registerPaymentCore(values(), ACTOR)
    expect(result).toMatchObject({ ok: false, existingPaymentId: "payment-1" })
    expect(!result.ok && result.error).toContain("stornato")
  })

  it("scadenza non dovuta esclusa: il secondo tentativo ripete gli avvisi", async () => {
    db.schedules[1].status = "WAIVED"
    const both = values({
      paymentScheduleIds: ["dic", "gen"],
      scheduleAmountsEur: { dic: 40, gen: 40 },
      amountEur: 80,
    })
    const first = await registerPaymentCore(both, ACTOR)
    expect(first).toMatchObject({ ok: true })
    expect(first.ok && first.warnings).toHaveLength(2)
    expect(await registerPaymentCore(both, ACTOR)).toEqual(first)
  })
})
