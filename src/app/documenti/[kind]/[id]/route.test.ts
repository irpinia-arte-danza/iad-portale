import { NextRequest, NextResponse } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { FakeStorage } from "@/lib/supabase/testing/fake-storage"

// «Scarica»: chi ha diritto riceve il redirect al link firmato e lascia una
// riga di audit; tutti gli altri un 404, senza link e senza audit. Il Prisma
// finto legge davvero il where delle query.

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`
const minor = { id: "a1", deletedAt: null as Date | null, dateOfBirth: new Date("2016-05-01"), parents: ["p1"] }
const adult = { ...minor, id: "a2", dateOfBirth: new Date("2000-05-01") }
const trashed = { ...minor, id: "a3", deletedAt: new Date() }

type Row = { id: string; filePath: string | null; deletedAt: Date | null; athlete: typeof minor }
const row = (n: number, athlete = minor, extra: Partial<Row> = {}): Row => ({
  id: id(n), filePath: `${n}.pdf`, deletedAt: null, athlete, ...extra,
})
const ROWS = [
  row(1),
  row(2, adult),
  row(3, trashed),
  row(4, minor, { deletedAt: new Date() }),
  row(5, minor, { filePath: null }),
]

type AthleteWhere = {
  id?: string
  parentRelations?: { some: { parentId: string } }
  dateOfBirth?: { gt: Date }
}
async function findFirst({ where }: { where: { id: string; athlete?: AthleteWhere } }) {
  return (
    ROWS.find((r) => {
      if (r.id !== where.id || r.deletedAt) return false
      const a = where.athlete
      if (!a) return true
      return (
        !r.athlete.deletedAt &&
        (!a.id || a.id === r.athlete.id) &&
        (!a.parentRelations || r.athlete.parents.includes(a.parentRelations.some.parentId)) &&
        (!a.dateOfBirth || r.athlete.dateOfBirth > a.dateOfBirth.gt)
      )
    }) ?? null
  )
}

const storage = new FakeStorage()
const state = {
  account: null as null | Record<string, unknown>,
  audits: [] as Record<string, unknown>[],
  auditFails: false,
}

vi.mock("@/lib/auth/route-account", () => ({
  accountForRoute: async () =>
    state.account
      ? { ok: true, account: { state: "ok", ...state.account } }
      : { ok: false, response: NextResponse.redirect("https://area.test/login") },
}))
vi.mock("@/lib/logging/log-error", () => ({ logError: vi.fn() }))
vi.mock("@/lib/supabase/admin-client", () => ({ createAdminClient: () => storage.client() }))
vi.mock("@/lib/prisma", () => ({
  prisma: {
    medicalCertificate: { findFirst },
    affiliation: { findFirst },
    consent: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        ROWS.find((r) => r.id === where.id) ?? null,
    },
    auditLog: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        if (state.auditFails) throw new Error("audit failed")
        state.audits.push(data)
      },
    },
  },
}))

const { GET } = await import("./route")
const open = (kind: string, docId: string) =>
  GET(new NextRequest(`https://area.test/documenti/${kind}/${docId}`), {
    params: Promise.resolve({ kind, id: docId }),
  })

const none = { parentId: null, teacherId: null, athleteId: null }
const ADMIN = { userId: "u-admin", role: "ADMIN", ...none }
const PARENT = { userId: "u-parent", role: "PARENT", ...none, parentId: "p1" }
const OTHER_PARENT = { ...PARENT, parentId: "p2" }
const ADULT = { userId: "u-adult", role: "ATHLETE", ...none, athleteId: "a2" }
const TEACHER = { userId: "u-teacher", role: "TEACHER", ...none, teacherId: "t1" }
const CARD_MANAGER = { userId: "u-ref", role: "CARD_MANAGER", ...none }

const BUCKET = { certificati: "medical-certificates", consensi: "consents", tessere: "affiliation-cards" }

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {})
  storage.reset()
  for (const bucket of Object.values(BUCKET))
    for (const r of ROWS) if (r.filePath) storage.files.set(`${bucket}/${r.filePath}`, "pdf")
  state.audits = []
  state.auditFails = false
})

describe("GET /documenti/[kind]/[id]", () => {
  it.each([
    [ADMIN, "certificati", 1, "MedicalCertificate"],
    [ADMIN, "consensi", 1, "Consent"],
    [ADMIN, "tessere", 1, "Affiliation"],
    [ADMIN, "certificati", 2, "MedicalCertificate"],
    // Il modulo di un consenso nel Cestino resta apribile
    [ADMIN, "consensi", 4, "Consent"],
    [PARENT, "tessere", 1, "Affiliation"],
    [ADULT, "tessere", 2, "Affiliation"],
  ] as const)("%o apre %s %i", async (account, kind, n, entityType) => {
    state.account = account
    const response = await open(kind, id(n))
    expect(response.status).toBe(303)
    expect(response.headers.get("location")).toBe(`https://storage.test/${BUCKET[kind]}/${n}.pdf?s=300`)
    expect(response.headers.get("cache-control")).toBe("private, no-store")
    expect(state.audits).toEqual([
      {
        userId: account.userId,
        action: "EXPORT",
        entityType,
        entityId: id(n),
        changes: { change: "FILE_OPEN", by: account.role },
      },
    ])
  })

  it.each([
    [TEACHER, "certificati", id(1)],
    [TEACHER, "tessere", id(1)],
    [TEACHER, "consensi", id(1)],
    [CARD_MANAGER, "certificati", id(1)],
    [CARD_MANAGER, "tessere", id(1)],
    [OTHER_PARENT, "certificati", id(1)],
    [OTHER_PARENT, "tessere", id(1)],
    // Il certificato è solo dell'admin: né la figlia minorenne né il proprio
    [PARENT, "certificati", id(1)],
    [ADULT, "certificati", id(2)],
    [PARENT, "consensi", id(1)],
    [PARENT, "tessere", id(2)],
    [PARENT, "tessere", id(3)],
    [PARENT, "tessere", id(4)],
    [PARENT, "tessere", id(5)],
    [ADULT, "tessere", id(1)],
    [ADULT, "consensi", id(2)],
    [ADMIN, "certificati", id(4)],
    [ADMIN, "certificati", id(5)],
    [ADMIN, "certificati", id(99)],
    [ADMIN, "certificati", "non-un-uuid"],
    [ADMIN, "altro", id(1)],
  ] as const)("%o non apre %s %s: 404", async (account, kind, docId) => {
    state.account = account
    expect((await open(kind, docId)).status).toBe(404)
    expect(state.audits).toEqual([])
  })

  it("senza sessione risponde accountForRoute", async () => {
    state.account = null
    expect((await open("certificati", id(1))).headers.get("location")).toBe("https://area.test/login")
  })

  it("Storage giù, o audit che non si scrive: nessun file, pagina di messaggio", async () => {
    state.account = ADMIN
    state.auditFails = true
    expect((await open("certificati", id(1))).status).toBe(502)
    state.auditFails = false
    storage.refuse.add("sign")
    expect((await open("certificati", id(1))).status).toBe(502)
    expect(state.audits).toEqual([])
  })
})
