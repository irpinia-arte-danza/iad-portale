import { beforeEach, describe, expect, it, vi } from "vitest"

// «Reinvia» dal registro email: ricevuta con allegato, sollecito solo se la
// rata è ancora da pagare, invito che resta riconoscibile come già mandato.

type Row = Record<string, unknown> & { id: string }
const db = vi.hoisted(() => ({
  logs: [] as Row[],
  schedules: [] as { id: string; status: string; dueDate: Date }[],
  created: [] as Record<string, unknown>[],
}))
const sendEmail = vi.hoisted(() => vi.fn())
const sendReceiptEmailCore = vi.hoisted(() => vi.fn())

vi.mock("next/cache", () => ({ revalidatePath: () => {} }))
vi.mock("@/lib/auth/require-admin", () => ({
  requireAdmin: async () => ({ userId: "admin" }),
}))
vi.mock("@/lib/resend/send-quota", () => ({ emailQuotaBlock: async () => null }))
vi.mock("@/lib/resend/send-email", () => ({ sendEmail }))
vi.mock("@/lib/receipts/send-receipt-email", () => ({ sendReceiptEmailCore }))
vi.mock("@/lib/prisma", () => ({
  prisma: {
    emailLog: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        db.logs.find((l) => l.id === where.id) ?? null,
      findMany: async ({ where }: { where: { bodyHtml: string; recipientEmail: string } }) =>
        db.logs.filter(
          (l) =>
            l.status === "FAILED" &&
            l.paymentScheduleId !== null &&
            l.bodyHtml === where.bodyHtml &&
            l.recipientEmail === where.recipientEmail,
        ),
      createMany: async ({ data }: { data: Record<string, unknown>[] }) =>
        db.created.push(...data),
    },
    paymentSchedule: {
      findMany: async ({ where }: { where: { id: { in: string[] } } }) =>
        db.schedules.filter((s) => where.id.in.includes(s.id)),
    },
  },
}))

const { resendFromLog } = await import("./actions")

function log(id: string, over: Record<string, unknown> = {}): Row {
  return {
    id,
    status: "FAILED",
    recipientEmail: "anna@example.com",
    recipientName: "Anna",
    templateSlug: "sollecito",
    subject: "S",
    bodyHtml: "<p>T</p>",
    bodyText: null,
    athleteId: null,
    parentId: null,
    paymentScheduleId: null,
    receiptId: null,
    milestoneKey: null,
    sentAt: new Date("2027-01-04T10:00:00Z"),
    ...over,
  }
}

beforeEach(() => {
  db.logs = []
  db.schedules = []
  db.created = []
  sendEmail.mockReset().mockResolvedValue({ success: true, providerId: "x" })
  sendReceiptEmailCore.mockReset().mockResolvedValue({ ok: true })
})

describe("reinvio di un sollecito", () => {
  it("rata incassata: «già incassata», nessun invio e nessuna riga", async () => {
    db.logs = [log("l1", { paymentScheduleId: "s1" })]
    db.schedules = [{ id: "s1", status: "PAID", dueDate: new Date("2026-12-10") }]
    expect(await resendFromLog("l1")).toMatchObject({
      ok: false,
      error: expect.stringContaining("già incassata"),
    })
    expect(sendEmail).not.toHaveBeenCalled()
    expect(db.created).toHaveLength(0)
  })

  it("rata ancora dovuta: parte", async () => {
    db.logs = [log("l1", { paymentScheduleId: "s1" })]
    db.schedules = [{ id: "s1", status: "DUE", dueDate: new Date("2026-12-10") }]
    expect(await resendFromLog("l1")).toEqual({ ok: true })
    expect(sendEmail).toHaveBeenCalledTimes(1)
  })

  it("email con due rate: una email sola, una riga per rata", async () => {
    db.logs = [log("l1", { paymentScheduleId: "s1" }), log("l2", { paymentScheduleId: "s2" })]
    db.schedules = [{ id: "s1", status: "DUE", dueDate: new Date("2026-12-10") }, { id: "s2", status: "DUE", dueDate: new Date("2026-12-10") }]
    expect(await resendFromLog("l1")).toEqual({ ok: true })
    expect(sendEmail).toHaveBeenCalledTimes(1)
    expect(db.created.map((l) => l.paymentScheduleId)).toEqual(["s1", "s2"])
  })

  it("email con due rate, l'altra incassata: non parte", async () => {
    db.logs = [log("l1", { paymentScheduleId: "s1" }), log("l2", { paymentScheduleId: "s2" })]
    db.schedules = [{ id: "s1", status: "DUE", dueDate: new Date("2026-12-10") }, { id: "s2", status: "PAID", dueDate: new Date("2026-12-10") }]
    expect((await resendFromLog("l1")).ok).toBe(false)
    expect(sendEmail).not.toHaveBeenCalled()
  })
})

describe("reinvio di una ricevuta", () => {
  it("passa dall'invio delle ricevute, che mette l'allegato", async () => {
    db.logs = [log("l1", { receiptId: "r1", templateSlug: "ricevuta-emessa" })]
    expect(await resendFromLog("l1")).toEqual({ ok: true })
    expect(sendReceiptEmailCore).toHaveBeenCalledWith({ receiptId: "r1", adminUserId: "admin" })
    expect(sendEmail).not.toHaveBeenCalled()
  })

  it("il motivo del rifiuto arriva a schermo", async () => {
    db.logs = [log("l1", { receiptId: "r1" })]
    sendReceiptEmailCore.mockResolvedValue({ ok: false, code: "BLOCKED", error: "Annullata" })
    expect(await resendFromLog("l1")).toEqual({ ok: false, error: "Annullata" })
  })

  it("ricevuta non più collegata: non parte un'email senza allegato", async () => {
    db.logs = [log("l1", { templateSlug: "ricevuta-emessa" })]
    expect((await resendFromLog("l1")).ok).toBe(false)
    expect(sendEmail).not.toHaveBeenCalled()
  })
})

it("l'invito a uno stage reinviato tiene la sua chiave: non riparte dal tasto", async () => {
  db.logs = [log("l1", { milestoneKey: "STAGE_INVITE:x", templateSlug: "stage-invite" })]
  await resendFromLog("l1")
  expect(db.created[0]).toMatchObject({ milestoneKey: "STAGE_INVITE:x", status: "SENT" })
})
