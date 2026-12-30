import { beforeEach, describe, expect, it, vi } from "vitest"

const h = vi.hoisted(() => ({
  payment: null as unknown,
  update: vi.fn(async () => ({})),
}))
vi.mock("server-only", () => ({}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/auth/require-admin", () => ({
  requireAdmin: async () => ({ userId: "admin" }),
}))
vi.mock("@/lib/prisma", () => ({
  prisma: {
    payment: { findFirst: async () => h.payment, update: h.update },
    auditLog: { create: async () => ({}) },
  },
}))

import { updatePayment } from "./actions"

const ID = "7f0c1c1e-3f0e-4c57-9d0e-0a3f0f7d9a01"
const payment = (feeType: string, paymentSchedules: number) => ({
  athleteId: ID,
  feeType,
  _count: { paymentSchedules },
})

describe("modifica di un pagamento: la descrizione obbligatoria non si svuota", () => {
  beforeEach(() => {
    h.update.mockClear()
  })

  it.each(["", "   ", undefined])("libero con causale Altro, «%s»: rifiutata", async (notes) => {
    h.payment = payment("OTHER", 0)
    const result = await updatePayment(ID, { notes })
    expect(result).toEqual({
      ok: false,
      error: "Scrivi la descrizione: è quella stampata sulla ricevuta",
    })
    expect(h.update).not.toHaveBeenCalled()
  })

  it.each([
    ["libero, causale Altro, con testo", "OTHER", 0, "Noleggio body"],
    ["libero, altra causale, vuota", "TRIAL_LESSON", 0, ""],
    ["con un mese, nota vuota", "MONTHLY", 1, ""],
  ])("%s: salvata", async (_, feeType, schedules, notes) => {
    h.payment = payment(feeType, schedules)
    expect(await updatePayment(ID, { notes })).toEqual({ ok: true })
    expect(h.update).toHaveBeenCalledOnce()
  })
})
