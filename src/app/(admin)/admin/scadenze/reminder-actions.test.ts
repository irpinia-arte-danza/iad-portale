import { beforeEach, describe, expect, it, vi } from "vitest"

// Solleciti dei contributi: lo stato della rata si rilegge prima di aprire
// WhatsApp o mandare l'email, e i recapiti di una minorenne non si usano mai.

type Status = "DUE" | "OVERDUE" | "PAID" | "WAIVED"
const db = vi.hoisted(() => ({
  schedules: [] as Record<string, unknown>[],
  audits: [] as unknown[],
  logs: [] as Record<string, unknown>[],
}))
const sendBatch = vi.hoisted(() => vi.fn())

vi.mock("next/cache", () => ({ revalidatePath: () => {} }))
vi.mock("@/lib/auth/require-admin", () => ({
  requireAdmin: async () => ({ userId: "admin" }),
}))
vi.mock("@/lib/queries/active-schedule-filter", () => ({
  withActiveCourseOrAssociationScheduleFilter: (where: unknown) => where,
}))
vi.mock("@/lib/resend/render-template", () => ({
  renderTemplate: async () => ({ subject: "S", bodyHtml: "<p>T</p>", bodyText: "T" }),
}))
vi.mock("@/lib/resend/send-batch", () => ({ sendBatch }))
vi.mock("@/lib/prisma", () => ({
  prisma: {
    paymentSchedule: {
      findFirst: async ({ where }: { where: { id: string } }) =>
        db.schedules.find((s) => s.id === where.id) ?? null,
      findMany: async ({ where }: { where: { id: { in: string[] } } }) =>
        db.schedules.filter((s) => where.id.in.includes(s.id as string)),
    },
    auditLog: { create: async ({ data }: { data: unknown }) => db.audits.push(data) },
    emailLog: {
      createMany: async ({ data }: { data: Record<string, unknown>[] }) =>
        db.logs.push(...data),
    },
  },
}))

const { previewReminder, recordWhatsappReminder, sendReminderBatch } =
  await import("./actions")

const ID = "00000000-0000-4000-8000-000000000001"
const ID2 = "00000000-0000-4000-8000-000000000002"

function schedule(
  id: string,
  status: Status,
  parentPhone: string | null | "nessun genitore" = "392 1234567",
) {
  return {
    id,
    status,
    feeType: "MONTHLY",
    amountCents: 4000,
    dueDate: new Date("2026-12-10"),
    notes: null,
    academicYear: { label: "2026-2027" },
    athlete: null,
    courseEnrollment: {
      course: { name: "Corso" },
      athlete: {
        id: `a-${id}`,
        firstName: "Lia",
        lastName: "Prova",
        email: "lia@example.com",
        phone: "333 0000001",
        dateOfBirth: new Date("2016-01-01"),
        parentRelations:
          parentPhone === "nessun genitore"
            ? []
            : [
                {
                  parent: {
                    id: `p-${id}`,
                    firstName: "Anna",
                    lastName: "Prova",
                    email: `${id}@example.com`,
                    phone: parentPhone,
                  },
                },
              ],
      },
    },
  }
}

beforeEach(() => {
  db.schedules = []
  db.audits = []
  db.logs = []
  sendBatch.mockReset()
  sendBatch.mockImplementation(async (items: unknown[]) => ({
    results: items.map(() => ({ success: true, providerId: "x" })),
  }))
})

describe("WhatsApp rilegge la rata", () => {
  it.each(["DUE", "OVERDUE"] as const)("%s: anteprima e traccia", async (status) => {
    db.schedules = [schedule(ID, status)]
    expect(await previewReminder(ID, "t")).toMatchObject({
      ok: true,
      preview: { recipientPhone: "392 1234567" },
    })
    expect(await recordWhatsappReminder(ID)).toEqual({ ok: true })
    expect(db.audits).toHaveLength(1)
  })

  it("incassata da un altro dispositivo: lo dice e non registra", async () => {
    db.schedules = [schedule(ID, "PAID")]
    const preview = await previewReminder(ID, "t")
    expect(preview).toMatchObject({ ok: false, error: expect.stringContaining("già incassata") })
    const trace = await recordWhatsappReminder(ID)
    expect(trace).toMatchObject({ ok: false, error: expect.stringContaining("già incassata") })
    expect(db.audits).toHaveLength(0)
  })

  it.each([null, "nessun genitore"] as const)(
    "minorenne, telefono del genitore %s: nessun numero e nessuna traccia",
    async (phone) => {
      db.schedules = [schedule(ID, "DUE", phone)]
      expect(await previewReminder(ID, "t")).toMatchObject({
        ok: true,
        preview: { recipientPhone: null },
      })
      expect(await recordWhatsappReminder(ID)).toMatchObject({ ok: false })
      expect(db.audits).toHaveLength(0)
    },
  )

  it("minorenne senza genitori: nemmeno la sua email in anteprima", async () => {
    db.schedules = [schedule(ID, "DUE", "nessun genitore")]
    expect(await previewReminder(ID, "t")).toMatchObject({
      preview: { recipientEmail: null, warning: expect.any(String) },
    })
  })
})

describe("sollecito di gruppo", () => {
  it("salta la rata incassata e dice perché, le altre partono", async () => {
    db.schedules = [schedule(ID, "PAID"), schedule(ID2, "DUE")]
    const response = await sendReminderBatch([ID, ID2], "t")
    expect(response.summary).toEqual({ sent: 1, failed: 0, skipped: 1 })
    expect(response.results.find((r) => r.scheduleId === ID)?.error).toContain("già incassata")
    expect(sendBatch.mock.calls[0][0]).toHaveLength(1)
    expect(db.logs.map((l) => l.paymentScheduleId)).toEqual([ID2])
  })
})
