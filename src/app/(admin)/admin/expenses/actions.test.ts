import { Prisma } from "@prisma/client"
import { beforeEach, describe, expect, it, vi } from "vitest"

const db = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[] }))

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/auth/require-admin", () => ({
  requireAdmin: async () => ({ userId: "admin" }),
}))
vi.mock("@/lib/audit/log-audit", () => ({ logAudit: vi.fn() }))
vi.mock("@/lib/fiscal-years", () => ({ fiscalYearForDate: async () => ({ id: "fy" }) }))
vi.mock("@/lib/prisma", () => ({
  prisma: {
    academicYear: { findFirst: async () => ({ id: "ay" }) },
    expense: {
      findUnique: async ({ where }: { where: { idempotencyKey: string } }) =>
        db.rows.find((r) => r.idempotencyKey === where.idempotencyKey) ?? null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        await Promise.resolve()
        if (db.rows.some((r) => r.idempotencyKey === data.idempotencyKey)) {
          throw new Prisma.PrismaClientKnownRequestError("unique", {
            code: "P2002",
            clientVersion: "test",
          })
        }
        const row = { id: `expense-${db.rows.length + 1}`, deletedAt: null, ...data }
        db.rows.push(row)
        return row
      },
    },
  },
}))

import { logAudit } from "@/lib/audit/log-audit"
import type { ExpenseCreateValues } from "@/lib/schemas/expense"

import { registerExpense } from "./actions"

const values = (over: Partial<ExpenseCreateValues> = {}): ExpenseCreateValues => ({
  idempotencyKey: "7f0c1c1e-3f0e-4c57-9d0e-0a3f0f7d9a01",
  type: "RENT",
  method: "TRANSFER",
  amountEur: 350,
  expenseDate: new Date("2026-12-01"),
  description: "Affitto dicembre",
  recipient: "",
  notes: "",
  ...over,
})

beforeEach(() => {
  db.rows = []
  vi.clearAllMocks()
})

describe("spesa ripetuta con la stessa chiave", () => {
  it("due invii insieme: una riga e una voce di audit", async () => {
    const results = await Promise.all([registerExpense(values()), registerExpense(values())])
    expect(results).toEqual([
      { ok: true, data: { id: "expense-1" } },
      { ok: true, data: { id: "expense-1" } },
    ])
    expect(db.rows).toHaveLength(1)
    expect(logAudit).toHaveBeenCalledTimes(1)
  })

  it("dati cambiati: avvisa con la spesa che c'è, non scrive", async () => {
    await registerExpense(values())
    expect(await registerExpense(values({ amountEur: 300 }))).toMatchObject({
      ok: false,
      existingId: "expense-1",
    })
    expect(db.rows).toHaveLength(1)
  })

  it("senza chiave non registra", async () => {
    const old = values({ idempotencyKey: undefined })
    expect(await registerExpense(old)).toEqual({
      ok: false,
      error: "Ricarica la pagina e riprova",
    })
    expect(db.rows).toHaveLength(0)
  })
})
