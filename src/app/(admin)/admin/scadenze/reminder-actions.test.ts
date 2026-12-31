import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

// Solleciti dei contributi: lo stato della rata si rilegge prima di aprire
// WhatsApp o mandare l'email, e i recapiti di una minorenne non si usano mai.

type Status = "DUE" | "OVERDUE" | "PAID" | "WAIVED"
const db = vi.hoisted(() => ({
  schedules: [] as Record<string, unknown>[],
  audits: [] as { entityId: string }[],
  logs: [] as Record<string, unknown>[],
}))
const sendBatch = vi.hoisted(() => vi.fn())
const TEMPLATE = vi.hoisted(() => ({
  subject: "S",
  bodyHtml: "<p>T</p>",
  bodyText: "il contributo di {mese} per {allieva_nome}, {importo}",
}))

vi.mock("next/cache", () => ({ revalidatePath: () => {} }))
vi.mock("@/lib/auth/require-admin", () => ({
  requireAdmin: async () => ({ userId: "admin" }),
}))
vi.mock("@/lib/queries/active-schedule-filter", () => ({
  withActiveCourseOrAssociationScheduleFilter: (where: unknown) => where,
}))
vi.mock("@/lib/resend/render-template", () => ({
  getActiveTemplate: async () => TEMPLATE,
}))
vi.mock("@/lib/resend/send-batch", () => ({ sendBatch }))
const emailQuotaBlock = vi.hoisted(() => vi.fn<(count: number) => Promise<string | null>>(async () => null))
vi.mock("@/lib/resend/send-quota", () => ({ emailQuotaBlock }))
vi.mock("@/lib/prisma", () => ({
  prisma: {
    paymentSchedule: {
      // Per id, oppure le rate in ritardo di una famiglia
      findMany: async ({
        where,
      }: {
        where: {
          id?: { in: string[] }
          status?: { in: string[] }
          dueDate?: { lt: Date }
        }
      }) =>
        db.schedules.filter((s) =>
          where.id
            ? where.id.in.includes(s.id as string)
            : where.status!.in.includes(s.status as string) &&
              (s.dueDate as Date) < where.dueDate!.lt,
        ),
    },
    auditLog: {
      findMany: async () => [],
      createMany: async ({ data }: { data: { entityId: string }[] }) =>
        db.audits.push(...data),
    },
    emailLog: {
      findMany: async () => [],
      createMany: async ({ data }: { data: Record<string, unknown>[] }) =>
        db.logs.push(...data),
    },
  },
}))

const {
  loadReminder,
  recordWhatsappReminder,
  sendReminderBatch,
} = await import("./actions")

const { composeReminder } = await import("@/lib/scadenze/reminder-message")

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

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-03T09:00:00Z") })
})
afterAll(() => {
  vi.useRealTimers()
})

beforeEach(() => {
  db.schedules = []
  db.audits = []
  db.logs = []
  sendBatch.mockReset()
  sendBatch.mockImplementation(async (items: unknown[]) => ({
    results: items.map(() => ({ success: true, providerId: "x" })),
  }))
})

// Stessa mamma per tutte le rate date, figlie diverse
function siblings(rates: [id: string, athlete: string, status?: Status][]) {
  return rates.map(([id, firstName, status = "DUE"]) => {
    const s = schedule(id, status)
    const athlete = s.courseEnrollment.athlete
    Object.assign(athlete, { id: `a-${firstName}`, firstName })
    Object.assign(athlete.parentRelations[0].parent, {
      id: "mamma",
      email: "mamma@example.com",
    })
    return s
  })
}

const ID3 = "00000000-0000-4000-8000-000000000003"
const ID4 = "00000000-0000-4000-8000-000000000004"

describe("una famiglia: tutte le rate in ritardo", () => {
  const famiglia = () =>
    siblings([
      [ID, "Noemi"],
      [ID2, "Noemi"],
      [ID3, "Sara"],
      [ID4, "Sara"],
    ])

  it("dalla riga: quattro rate, tutte spuntate", async () => {
    db.schedules = [...famiglia(), schedule("altra", "DUE")]
    const result = await loadReminder([ID], "FAMILY")
    expect(result).toMatchObject({
      ok: true,
      setup: { kind: "FAMILY", checkedIds: [ID, ID2, ID3, ID4], leftOut: null },
    })
  })

  it("dalla selezione: si vedono tutte, spuntate solo le scelte", async () => {
    db.schedules = famiglia()
    const result = await loadReminder([ID, ID3], "GIVEN")
    expect(result).toMatchObject({ setup: { kind: "FAMILY", checkedIds: [ID, ID3] } })
    expect(result.ok && result.setup.family?.rates).toHaveLength(4)
  })

  it("una figlia per cui riceve un altro genitore resta fuori", async () => {
    const rows = famiglia()
    Object.assign(rows[3].courseEnrollment.athlete, { id: "a-Altra" })
    Object.assign(rows[3].courseEnrollment.athlete.parentRelations[0].parent, { id: "papà" })
    db.schedules = rows
    expect(await loadReminder([ID], "FAMILY")).toMatchObject({
      setup: { checkedIds: [ID, ID2, ID3] },
    })
  })

  it("WhatsApp: una traccia per ogni rata elencata, la quarta no", async () => {
    db.schedules = famiglia()
    expect(await recordWhatsappReminder([ID, ID2, ID3])).toEqual({ ok: true })
    expect(db.audits.map((a) => a.entityId)).toEqual([ID, ID2, ID3])
  })

  it("una incassata nel frattempo: non registra, e il messaggio nuovo non la ha", async () => {
    const rows = famiglia()
    rows[1].status = "PAID"
    db.schedules = rows
    expect(await recordWhatsappReminder([ID, ID2])).toEqual({
      ok: false,
      error: "Nel frattempo dicembre 2026 di Noemi Prova non è più da sollecitare.",
    })
    expect(db.audits).toHaveLength(0)
    expect(await loadReminder([ID, ID2], "GIVEN")).toMatchObject({
      setup: { checkedIds: [ID], leftOut: "Prova: rata già incassata" },
    })
  })

  it("email: una sola, stesso testo del pannello, tutte le rate segnate", async () => {
    db.schedules = famiglia()
    const setup = await loadReminder([ID], "FAMILY")
    if (!setup.ok || !setup.setup.family) throw new Error("manca")
    const { recipientName, rates } = setup.setup.family
    const three = rates.slice(0, 3)
    const response = await sendReminderBatch(three.map((r) => r.scheduleId), "t")
    expect(response.emails).toEqual({ sent: 1, failed: 0 })
    expect(sendBatch.mock.calls[0][0]).toHaveLength(1)
    expect(sendBatch.mock.calls[0][0][0].text).toBe(
      composeReminder(TEMPLATE, recipientName, three).whatsappText,
    )
    expect(db.logs.map((l) => l.paymentScheduleId)).toEqual([ID, ID2, ID3])
  })

  it("rate di due famiglie non finiscono in una chat sola", async () => {
    db.schedules = [schedule(ID, "DUE"), schedule(ID2, "DUE")]
    expect(await recordWhatsappReminder([ID, ID2])).toMatchObject({ ok: false })
    expect(db.audits).toHaveLength(0)
  })
})

describe("WhatsApp rilegge la rata", () => {
  it.each(["DUE", "OVERDUE"] as const)("%s: anteprima e traccia", async (status) => {
    db.schedules = [schedule(ID, status)]
    expect(await loadReminder([ID], "FAMILY")).toMatchObject({
      ok: true,
      setup: { family: { recipientPhone: "392 1234567" } },
    })
    expect(await recordWhatsappReminder([ID])).toEqual({ ok: true })
    expect(db.audits).toHaveLength(1)
  })

  it("incassata da un altro dispositivo: lo dice e non registra", async () => {
    db.schedules = [schedule(ID, "PAID")]
    const error = expect.stringContaining("già incassata")
    expect(await loadReminder([ID], "FAMILY")).toMatchObject({ ok: false, error })
    expect(await recordWhatsappReminder([ID])).toMatchObject({ ok: false, error })
    expect(db.audits).toHaveLength(0)
  })

  it.each([null, "nessun genitore"] as const)(
    "minorenne, telefono del genitore %s: nessun numero e nessuna traccia",
    async (phone) => {
      db.schedules = [schedule(ID, "DUE", phone)]
      expect(await loadReminder([ID], "FAMILY")).toMatchObject({
        ok: true,
        setup: { family: { recipientPhone: null } },
      })
      expect(await recordWhatsappReminder([ID])).toMatchObject({ ok: false })
      expect(db.audits).toHaveLength(0)
    },
  )

  it("minorenne senza genitori: nemmeno la sua email in anteprima", async () => {
    db.schedules = [schedule(ID, "DUE", "nessun genitore")]
    expect(await loadReminder([ID], "FAMILY")).toMatchObject({
      setup: { family: { recipientEmail: null, warning: expect.any(String) } },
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

describe("3 gennaio 2027: la rata del 10 non si sollecita", () => {
  it("né anteprima, né WhatsApp, né email", async () => {
    db.schedules = [{ ...schedule(ID, "DUE"), dueDate: new Date("2027-01-10") }]
    const error = expect.stringContaining("non ancora scaduta")
    expect(await loadReminder([ID], "FAMILY")).toMatchObject({ ok: false, error })
    expect(await recordWhatsappReminder([ID])).toMatchObject({ ok: false, error })
    expect((await sendReminderBatch([ID], "t")).results[0]).toMatchObject({
      status: "SKIPPED",
      error,
    })
    expect(sendBatch).not.toHaveBeenCalled()
    expect(db.audits).toHaveLength(0)
  })
})

describe("chi resta fuori dal gruppo", () => {
  function family(id: string, lastName: string, email: string | null) {
    const s = schedule(id, "DUE")
    const athlete = s.courseEnrollment.athlete
    athlete.lastName = lastName
    Object.assign(athlete.parentRelations[0].parent, { email })
    return s
  }

  it("una famiglia senza email: un'email in meno, e la nomina prima e dopo", async () => {
    db.schedules = [family(ID, "Zoina", null), family(ID2, "Bianchi", "b@example.com")]
    const leftOut = "Zoina senza email: usa WhatsApp"
    expect(await loadReminder([ID, ID2], "GIVEN")).toMatchObject({
      ok: true,
      setup: { kind: "GROUP", emails: 1, leftOut, family: { rates: [{ scheduleId: ID2 }] } },
    })
    expect(await sendReminderBatch([ID, ID2], "t")).toMatchObject({
      emails: { sent: 1, failed: 0 },
      failedNames: null,
      leftOut,
    })
  })

  it("nessuna email possibile", async () => {
    db.schedules = [family(ID, "Zoina", null), schedule(ID2, "DUE", "nessun genitore")]
    expect(await loadReminder([ID, ID2], "GIVEN")).toMatchObject({
      setup: {
        emails: 0,
        family: null,
        leftOut: "Zoina senza email: usa WhatsApp · Prova senza genitore",
      },
    })
  })

  it("chi ha altre rate in ritardo non scelte si nomina, e non le riceve", async () => {
    db.schedules = [...siblings([[ID, "Noemi"], [ID2, "Noemi"]]), schedule(ID3, "DUE")]
    expect(await loadReminder([ID, ID3], "GIVEN")).toMatchObject({
      setup: { kind: "GROUP", emails: 2, notChosen: "Anna Prova (1 rata)" },
    })
    await sendReminderBatch([ID, ID3], "t")
    expect(db.logs.map((l) => l.paymentScheduleId)).toEqual([ID, ID3])
  })

  it("tre famiglie con più rate: tre email, anteprima uguale alla prima", async () => {
    db.schedules = [
      ...siblings([[ID, "Noemi"], [ID2, "Sara"]]),
      schedule(ID3, "DUE"),
      schedule(ID4, "DUE"),
    ]
    const ids = [ID, ID2, ID3, ID4]
    const plan = await loadReminder(ids, "GIVEN")
    if (!plan.ok || !plan.setup.family) throw new Error("manca")
    expect(plan.setup).toMatchObject({ kind: "GROUP", emails: 3 })
    const response = await sendReminderBatch(ids, "t")
    expect(response.emails).toEqual({ sent: 3, failed: 0 })
    const { recipientName, rates } = plan.setup.family
    expect(rates).toHaveLength(2)
    expect(sendBatch.mock.calls[0][0][0].text).toBe(
      composeReminder(TEMPLATE, recipientName, rates).bodyText,
    )
  })

  it("oltre il limite di invii: non parte niente e non resta traccia", async () => {
    db.schedules = [schedule(ID, "DUE"), schedule(ID3, "DUE")]
    emailQuotaBlock.mockResolvedValueOnce("Oggi resta 1 email")
    expect(await sendReminderBatch([ID, ID3], "t")).toMatchObject({
      quotaError: "Oggi resta 1 email",
      emails: { sent: 0, failed: 0 },
    })
    // Una per famiglia, non una per rata
    expect(emailQuotaBlock).toHaveBeenLastCalledWith(2)
    expect(sendBatch).not.toHaveBeenCalled()
    expect(db.logs).toEqual([])
  })

  it("invio non riuscito: il nome della famiglia", async () => {
    db.schedules = [schedule(ID, "DUE"), schedule(ID2, "PAID")]
    sendBatch.mockResolvedValueOnce({ results: [{ success: false, error: "no" }] })
    expect(await sendReminderBatch([ID, ID2], "t")).toMatchObject({
      emails: { sent: 0, failed: 1 },
      failedNames: "Anna Prova",
      leftOut: "Prova Lia: rata già incassata",
    })
  })
})

describe("contributo di iscrizione", () => {
  it("si legge bene nel pannello e nell'email", async () => {
    db.schedules = [{ ...schedule(ID, "DUE"), feeType: "ASSOCIATION" }]
    await sendReminderBatch([ID], "t")
    expect(sendBatch.mock.calls[0][0][0].text.replace(/\u00a0/g, " ")).toBe(
      "il contributo di iscrizione 2026/2027 per Lia Prova, 40,00 €",
    )
  })
})
