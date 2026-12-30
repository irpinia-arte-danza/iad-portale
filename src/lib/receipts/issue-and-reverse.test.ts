import { describe, expect, it, vi } from "vitest"

// ─────────────────────────────────────────────────────────────────────────
// Emissione, storno ed eliminazione dello stesso pagamento, insieme.
//
// Il database finto fa la sola cosa che conta qui: `SELECT … FOR UPDATE`
// ferma la seconda transazione finché la prima non ha finito, e ogni lettura
// lascia passare le altre. Senza il lock, o con la lettura prima del lock, i
// test falliscono.
// ─────────────────────────────────────────────────────────────────────────

const db = vi.hoisted(() => ({
  payment: { status: "PAID", deletedAt: null as Date | null },
  receipt: null as null | { id: string; receiptNumber: string; status: string },
  lock: Promise.resolve(),
}))

const pause = () => new Promise((r) => setTimeout(r, Math.random() * 3))

vi.mock("./receipt-pdf-store", () => ({ archiveReceiptPdf: async () => true }))
vi.mock("@/lib/fiscal-years", () => ({ fiscalYearForDate: vi.fn() }))
vi.mock("./numbering-context", () => ({
  ReceiptNumberingError: class extends Error {},
  loadNumberingContext: async () => ({
    config: { pattern: "{n}", padding: 3 },
    academicYearLabel: "2026-2027",
  }),
  assignSequence: async () => {
    await pause()
    return 1
  },
}))
vi.mock("./numbering-config", () => ({ formatReceiptNumber: () => "IAD/2026/001" }))
vi.mock("@/lib/prisma", () => {
  const person = {
    id: "p",
    firstName: "Anna",
    lastName: "Prova",
    email: null,
    fiscalCode: null,
    residenceStreet: null,
    residenceNumber: null,
    residenceCap: null,
    residenceCity: null,
    residenceProvince: null,
  }
  function transaction() {
    let release: (() => void) | null = null
    const none = { updateMany: async () => ({ count: 0 }) }
    const tx = {
      $queryRaw: async () => {
        const previous = db.lock
        db.lock = new Promise<void>((r) => (release = r))
        await previous
        return []
      },
      payment: {
        findFirst: async () => {
          const row = { ...db.payment, receipt: db.receipt && { ...db.receipt } }
          await pause()
          if (row.deletedAt) return null
          return {
            ...row,
            id: "pay",
            athleteId: "ath",
            feeType: "OTHER",
            amountCents: 4000,
            paymentDate: new Date("2026-12-30"),
            method: "CASH",
            notes: "Body",
            academicYear: { label: "2026-2027" },
            parent: person,
            athlete: { ...person, dateOfBirth: new Date("2014-01-01"), parentRelations: [] },
            paymentSchedules: [],
          }
        },
        update: async ({ data }: { data: object }) => {
          await pause()
          Object.assign(db.payment, data)
        },
      },
      receipt: {
        findUnique: async () => db.receipt && { ...db.receipt },
        create: async ({ data }: { data: { receiptNumber: string; status: string } }) => {
          await pause()
          db.receipt = { id: "rec", receiptNumber: data.receiptNumber, status: data.status }
          return db.receipt
        },
        update: async ({ data }: { data: object }) => Object.assign(db.receipt!, data),
      },
      auditLog: { create: async () => ({}) },
      paymentSchedule: none,
      stageEnrollment: none,
      costumeAssignment: none,
    }
    return { tx, end: () => release?.() }
  }
  return {
    prisma: {
      $transaction: async (run: (tx: unknown) => Promise<unknown>) => {
        const { tx, end } = transaction()
        try {
          return await run(tx)
        } finally {
          end()
        }
      },
    },
  }
})

import { deletePaymentCore, reversePaymentCore } from "@/lib/payments/register-payment"

import { issueReceiptCore } from "./issue-receipt"

const issue = () => issueReceiptCore({ paymentId: "pay", adminUserId: "admin" })
const reverse = () => reversePaymentCore({ paymentId: "pay", userId: "admin", reason: "Prova" })

function reset() {
  db.payment = { status: "PAID", deletedAt: null }
  db.receipt = null
  db.lock = Promise.resolve()
}

// Venti giri, a turno parte prima l'una o l'altra
async function rounds(
  other: () => Promise<unknown>,
  check: () => void,
): Promise<void> {
  for (let round = 0; round < 20; round++) {
    reset()
    const pair = round % 2 ? [other, issue] : [issue, other]
    await Promise.all(pair.map((run) => run()))
    check()
  }
}

describe("due azioni insieme sullo stesso pagamento", () => {
  it("storno ed emissione: mai una ricevuta valida su un pagamento stornato", async () => {
    await rounds(reverse, () => {
      expect(db.payment.status).toBe("REVERSED")
      expect(db.receipt?.status ?? "NESSUNA").not.toBe("VALID")
    })
  })

  it("eliminazione ed emissione: vince una sola", async () => {
    await rounds(
      () => deletePaymentCore("pay"),
      () => expect(db.payment.deletedAt === null).toBe(db.receipt !== null),
    )
  })
})
