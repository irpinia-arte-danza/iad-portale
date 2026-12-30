import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

// ─────────────────────────────────────────────────────────────────────────
// Ricevute da consegnare a cavallo d'anno: il riquadro della dashboard, il
// contatore del menu, il chip e l'elenco devono dire lo stesso numero, e le
// ricevute di dicembre non devono sparire il 1° gennaio.
// Le query vere girano su un finto prisma che applica i filtri usati qui.
// ─────────────────────────────────────────────────────────────────────────

type Row = {
  id: string
  issueDate: Date
  status: "VALID" | "CANCELLED"
}

const db = vi.hoisted(() => ({
  receipts: [] as unknown[],
  emails: [] as { receiptId: string; status: string; sentAt: Date }[],
  audits: [] as { entityId: string; action: string; createdAt: Date }[],
}))

type Where = {
  AND?: Where[]
  OR?: Where[]
  id?: { in: string[] }
  issueDate?: { gte: Date; lt: Date }
  status?: string | { not: string }
}

function matches(row: Row, where: Where): boolean {
  for (const key of Object.keys(where)) {
    if (!["AND", "OR", "id", "issueDate", "status"].includes(key)) {
      throw new Error(`Filtro non previsto dal finto prisma: ${key}`)
    }
  }
  const { AND, OR, id, issueDate, status } = where
  if (AND && !AND.every((w) => matches(row, w))) return false
  if (OR && !OR.some((w) => matches(row, w))) return false
  if (id && !id.in.includes(row.id)) return false
  if (issueDate && !(row.issueDate >= issueDate.gte && row.issueDate < issueDate.lt))
    return false
  if (typeof status === "string" && row.status !== status) return false
  if (typeof status === "object" && row.status === status.not) return false
  return true
}

vi.mock("@/lib/prisma", () => {
  const find = (where: Where) =>
    (db.receipts as Row[]).filter((r) => matches(r, where))
  return {
    prisma: {
      receipt: {
        findMany: async ({
          where,
          orderBy,
        }: {
          where: Where
          orderBy?: { issueDate?: "asc" | "desc" }[]
        }) => {
          const sign = orderBy?.[0]?.issueDate === "desc" ? -1 : 1
          return find(where).sort(
            (a, b) => sign * (a.issueDate.getTime() - b.issueDate.getTime()),
          )
        },
        count: async ({ where }: { where: Where }) => find(where).length,
        aggregate: async ({ where }: { where: Where }) => ({
          _count: { _all: find(where).length },
          _sum: { amountCents: find(where).length * 4000 },
        }),
      },
      emailLog: {
        findMany: async ({
          where,
        }: {
          where: {
            receiptId: { in: string[] }
            status: { not?: string; notIn?: string[] }
          }
        }) =>
          db.emails.filter(
            (e) =>
              where.receiptId.in.includes(e.receiptId) &&
              e.status !== where.status.not &&
              !where.status.notIn?.includes(e.status),
          ),
      },
      auditLog: {
        findMany: async ({ where }: { where: { entityId: { in: string[] } } }) =>
          db.audits.filter((a) => where.entityId.in.includes(a.entityId)),
      },
      parent: { findMany: async () => [] },
      paymentSchedule: {
        count: async () => 0,
        aggregate: async () => ({
          _count: { _all: 0 },
          _sum: { amountCents: 0 },
        }),
      },
    },
  }
})
vi.mock("@/lib/auth/require-admin", () => ({ requireAdmin: async () => ({}) }))
vi.mock("@/lib/receipts/receipt-email-status", () => ({
  getReceiptEmailStates: async () => ({}),
}))
vi.mock("@/lib/receipts/receipt-recipient", () => ({
  getReceiptRecipients: async (ids: string[]) =>
    Object.fromEntries(ids.map((id) => [id, { email: "a@example.it", profileHref: null }])),
}))
vi.mock("../athletes/queries", () => ({
  countAthleteSteps: async () => ({ guardian: 0, course: 0, email: 0, privacy: 0 }),
}))
vi.mock("../medical-certificates/queries", () => ({
  getCertificateStatusCounts: async () => ({ expired: 0, expiring: 0, missing: 0 }),
}))
vi.mock("../payments/queries", () => ({
  countPaymentsMissingReceipt: async () => 0,
}))
vi.mock("../parents/queries", () => ({ countParentsWithoutAccess: async () => 0 }))
vi.mock("../scadenze/queries", () => ({
  scadenzeWhere: () => ({}),
}))
vi.mock("../tessere/queries", () => ({
  countTesseramentoQueue: async () => 0,
  getCurrentSeasonYear: async () => 2026,
}))

import { getNavCounters, getTodoCounters } from "../dashboard/queries"
import { listReceipts } from "./queries"

function receipt(id: string, day: string, status: Row["status"] = "VALID") {
  return {
    id,
    issueDate: new Date(`${day}T00:00:00.000Z`),
    status,
    payerId: null,
    payerName: "Pagante Di Prova",
    payerEmail: null,
    athleteName: "Allieva Di Prova",
    payment: null,
  }
}

const ids = (items: { id: string }[]) => items.map((r) => r.id)

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date("2027-01-05T10:00:00Z"))
  db.receipts = [
    receipt("dic-da-consegnare", "2026-12-30"),
    receipt("dic-consegnata", "2026-12-29"),
    receipt("dic-annullata", "2026-12-28", "CANCELLED"),
    receipt("gen-da-consegnare", "2027-01-04"),
    receipt("gen-consegnata", "2027-01-05"),
  ]
  db.emails = [
    { receiptId: "dic-consegnata", status: "SENT", sentAt: new Date("2026-12-29T10:00:00Z") },
    // Invio fallito: la famiglia non ha niente
    { receiptId: "dic-da-consegnare", status: "FAILED", sentAt: new Date("2026-12-30T10:00:00Z") },
  ]
  db.audits = [
    {
      entityId: "gen-consegnata",
      action: "RECEIPT_DELIVERED_BY_HAND",
      createdAt: new Date("2027-01-05T09:00:00Z"),
    },
  ]
})
afterEach(() => vi.useRealTimers())

describe("oggi è il 5 gennaio 2027", () => {
  it("la ricevuta del 30/12/2026 non consegnata è nel riquadro, nel menu e nell'elenco", async () => {
    const list = await listReceipts({ year: 2027, stato: "da-consegnare" })
    expect(ids(list.items)).toEqual(["gen-da-consegnare", "dic-da-consegnare"])
    expect(list.counts["da-consegnare"]).toBe(2)

    expect((await getTodoCounters()).ricevuteDaConsegnare).toBe(2)
    expect((await getNavCounters())["/admin/receipts"]?.count).toBe(2)
  })

  it("email tornata indietro: di nuovo da consegnare, contatore +1, e lo dice", async () => {
    db.emails[0].status = "BOUNCED"
    const list = await listReceipts({ year: 2027, stato: "da-consegnare" })
    expect(ids(list.items)).toContain("dic-consegnata")
    expect(list.counts["da-consegnare"]).toBe(3)
    expect((await getTodoCounters()).ricevuteDaConsegnare).toBe(3)
    expect((await getNavCounters())["/admin/receipts"]?.count).toBe(3)
    const row = list.items.find((r) => r.id === "dic-consegnata")
    expect(row?.deliveryLabel).toEqual({
      text: "Email tornata indietro",
      tone: "block",
    })
  })

  it("«Da consegnare» non cambia scegliendo un altro anno", async () => {
    const list = await listReceipts({ year: 2026, stato: "da-consegnare" })
    expect(ids(list.items)).toEqual(["gen-da-consegnare", "dic-da-consegnare"])
  })

  it("gli altri filtri e i totali restano sull'anno scelto", async () => {
    const tutte = await listReceipts({ year: 2027, stato: "tutte" })
    expect(ids(tutte.items)).toEqual(["gen-consegnata", "gen-da-consegnare"])
    expect(tutte.counts).toEqual({
      "da-consegnare": 2,
      consegnate: 1,
      annullate: 0,
      tutte: 2,
    })
    expect(tutte.summary.validCount).toBe(2)

    const annullate = await listReceipts({ year: 2026, stato: "annullate" })
    expect(ids(annullate.items)).toEqual(["dic-annullata"])
    const consegnate = await listReceipts({ year: 2026, stato: "consegnate" })
    expect(ids(consegnate.items)).toEqual(["dic-consegnata"])
  })

  it("50 per pagina, dalla più recente; il contatore resta quello intero", async () => {
    db.receipts = Array.from({ length: 60 }, (_, i) =>
      receipt(`r${i}`, `2027-01-${String((i % 28) + 1).padStart(2, "0")}`),
    )
    const first = await listReceipts({ year: 2027, stato: "tutte" })
    const second = await listReceipts({ year: 2027, stato: "tutte", page: 2 })
    expect(first).toMatchObject({ totalCount: 60, totalPages: 2 })
    expect(first.items).toHaveLength(50)
    expect(second.items).toHaveLength(10)
    expect(first.counts.tutte).toBe(60)
    expect(first.items[0].issueDate.getUTCDate()).toBe(28)
    expect(new Set([...ids(first.items), ...ids(second.items)]).size).toBe(60)
  })
})
