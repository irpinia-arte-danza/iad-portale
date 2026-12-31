import { beforeEach, describe, expect, it, vi } from "vitest"

const db = vi.hoisted(() => ({
  emailLog: { findFirst: vi.fn(), updateMany: vi.fn() },
}))
vi.mock("@/lib/prisma", () => ({ prisma: db }))
vi.mock("svix", () => ({
  Webhook: class {
    verify(body: string) {
      return JSON.parse(body)
    }
  },
}))

import { emailFailureReason } from "@/lib/email/failure-reason"

import { POST } from "./route"

async function send(type: string, data: object, status = "SENT") {
  db.emailLog.findFirst.mockResolvedValue({ id: "l1", status, deliveredAt: null, errorMessage: null })
  await POST(
    new Request("http://localhost/api/webhooks/resend", {
      method: "POST",
      body: JSON.stringify({ type, data: { email_id: "e1", ...data } }),
    }) as never,
  )
  return db.emailLog.updateMany.mock.calls[0]?.[0].data
}

beforeEach(() => {
  vi.stubEnv("RESEND_WEBHOOK_SECRET", "whsec_x")
  db.emailLog.updateMany.mockReset()
})

describe("webhook di Resend", () => {
  it("email.failed: non inviata, con il motivo in italiano", async () => {
    const data = await send("email.failed", { failed: { reason: "reached_daily_quota" } })
    expect(data.status).toBe("FAILED")
    expect(emailFailureReason(data.status, data.errorMessage)).toBe("limite di invii raggiunto")
  })

  it("email.suppressed: respinta, come una casella che non riceve", async () => {
    const data = await send("email.suppressed", {
      suppressed: { type: "OnAccountSuppressionList", message: "Resend has suppressed sending" },
    })
    expect(data.status).toBe("BOUNCED")
    expect(emailFailureReason(data.status, data.errorMessage)).toBe("casella piena o inesistente")
  })

  it("un evento in ritardo non cancella la consegna", async () => {
    expect(await send("email.failed", {}, "DELIVERED")).toBeUndefined()
    expect(await send("email.suppressed", {}, "OPENED")).toBeUndefined()
  })
})
