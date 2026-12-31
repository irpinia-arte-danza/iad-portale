import { beforeEach, describe, expect, it, vi } from "vitest"

import { dateOnly } from "@/lib/utils/date-only"

// Due conferme insieme (due dispositivi, doppio tocco): le letture vedono
// tutte e due «non confermata», la scrittura condizionata ne fa passare una.
// Il database finto fa come Postgres: updateMany guarda la riga quando scrive.

const ID = "00000000-0000-4000-8000-0000000000d1"
const db = vi.hoisted(() => ({
  row: { confirmed: false, paymentMode: null as string | null },
  schedules: [] as unknown[],
  audits: [] as unknown[],
}))

vi.mock("next/cache", () => ({ revalidatePath: () => {} }))
vi.mock("@/lib/auth/require-admin", () => ({
  requireAdmin: async () => ({ userId: "u" }),
}))
vi.mock("@/lib/prisma", () => {
  const client = {
    showcaseParticipation: {
      findUnique: async () => {
        const row = { ...db.row }
        await Promise.resolve()
        return {
          id: ID,
          ...row,
          showcase: {
            id: "s",
            title: "Saggio",
            deletedAt: null,
            academicYearId: "ay",
            firstInstallmentCents: 4000,
            secondInstallmentCents: 6000,
            firstDeadline: dateOnly(2027, 0, 31),
            secondDeadline: dateOnly(2027, 3, 30),
          },
        }
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { confirmed: boolean }
        data: { paymentMode: string }
      }) => {
        await Promise.resolve()
        if (db.row.confirmed !== where.confirmed) return { count: 0 }
        Object.assign(db.row, { confirmed: true, paymentMode: data.paymentMode })
        return { count: 1 }
      },
    },
    paymentSchedule: {
      create: async ({ data }: { data: unknown }) => void db.schedules.push(data),
      createMany: async ({ data }: { data: unknown[] }) => void db.schedules.push(...data),
    },
    auditLog: { create: async ({ data }: { data: unknown }) => void db.audits.push(data) },
  }
  return {
    prisma: {
      ...client,
      $transaction: (run: (tx: typeof client) => Promise<unknown>) => run(client),
    },
  }
})

const { confirmParticipation } = await import("./actions")

describe("due conferme insieme", () => {
  beforeEach(() => {
    db.row = { confirmed: false, paymentMode: null }
    db.schedules = []
    db.audits = []
  })

  it("stesso piano: rate create una volta, tutte e due a buon fine", async () => {
    const results = await Promise.all([
      confirmParticipation({ participationId: ID, paymentMode: "SPLIT" }),
      confirmParticipation({ participationId: ID, paymentMode: "SPLIT" }),
    ])
    expect(results).toEqual([{ ok: true }, { ok: true }])
    expect(db.schedules).toHaveLength(2)
    expect(db.audits).toHaveLength(1)
  })

  it("piani diversi: vale la prima, l'altra lo dice", async () => {
    const results = await Promise.all([
      confirmParticipation({ participationId: ID, paymentMode: "SINGLE" }),
      confirmParticipation({ participationId: ID, paymentMode: "SPLIT" }),
    ])
    expect(results.filter((r) => r.ok)).toHaveLength(1)
    expect(db.schedules).toHaveLength(db.row.paymentMode === "SINGLE" ? 1 : 2)
  })
})
