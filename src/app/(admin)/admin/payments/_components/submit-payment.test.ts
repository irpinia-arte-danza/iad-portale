import { readFileSync } from "node:fs"
import path from "node:path"

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { ACTION_TIMEOUT_MS } from "@/lib/actions/call-action"
import type { PaymentCreateValues } from "@/lib/schemas/payment"

const { registerPayment } = vi.hoisted(() => ({ registerPayment: vi.fn() }))
vi.mock("../actions", () => ({ registerPayment }))
vi.mock("sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn() } }))
vi.mock("@/lib/logging/log-error", () => ({ logError: vi.fn() }))

import { submitPayment } from "./submit-payment"

const payload = { idempotencyKey: "key-1", amountEur: 40 } as PaymentCreateValues
const saved = vi.fn()
const failed = vi.fn()

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
})
afterEach(() => vi.useRealTimers())

describe("incasso con la risposta che non arriva", () => {
  it("dopo il timeout si riprova con la stessa chiave: una riga, e si va alla ricevuta", async () => {
    const rows = new Map<string, string>()
    registerPayment.mockImplementation((values: PaymentCreateValues) => {
      const existing = rows.get(values.idempotencyKey)
      if (!existing) {
        rows.set(values.idempotencyKey, "payment-1")
        return new Promise(() => {})
      }
      return Promise.resolve({ ok: true, data: { id: existing, warnings: [] } })
    })

    const first = submitPayment(payload, { saved, failed })
    await vi.advanceTimersByTimeAsync(ACTION_TIMEOUT_MS)
    await first
    expect(saved).not.toHaveBeenCalled()
    expect(failed.mock.calls[0][0].message).toContain("non viene registrato due volte")

    await submitPayment(payload, { saved, failed })
    expect(rows.size).toBe(1)
    expect(saved).toHaveBeenCalledExactlyOnceWith("payment-1")
  })

  it("dati cambiati: avviso con il link al pagamento, niente ricevuta", async () => {
    registerPayment.mockResolvedValue({ ok: false, error: "c'è già", existingId: "p-1" })
    await submitPayment(payload, { saved, failed })
    expect(saved).not.toHaveBeenCalled()
    expect(failed).toHaveBeenCalledWith({
      message: "c'è già",
      link: {
        href: "/admin/payments?pagamento=p-1",
        label: "Apri il pagamento registrato",
      },
    })
  })
})

describe("da ogni punto di incasso", () => {
  const read = (file: string) => readFileSync(path.join(__dirname, file), "utf8")

  it("la chiave cambia solo a pagamento salvato, mai a tentativo fallito", () => {
    const form = read("payment-form.tsx")
    expect(form.match(/renewIdempotencyKey\(\)/g)).toHaveLength(1)
    expect(form).toMatch(/saved: \(paymentId\) => \{\s*renewIdempotencyKey\(\)/)
  })

  it.each(["payment-create-dialog.tsx", "../../athletes/_components/schedule-settle-dialog.tsx"])(
    "%s: il pagamento salvato apre il pannello della ricevuta",
    (file) => {
      expect(read(file)).toMatch(
        /onSuccess=\{\(paymentId\) => \{\s*setRegistered\(true\)[\s\S]*?receipt\.begin\(paymentId\)/,
      )
    },
  )
})
