import { beforeEach, describe, expect, it, vi } from "vitest"

import { FakeStorage } from "@/lib/supabase/testing/fake-storage"

// Certificati e consensi con uno Storage e un database che si rompono nel
// punto sbagliato: il documento che c'era prima si apre ancora, quello
// salvato non si cancella.

const ATHLETE = "00000000-0000-4000-8000-0000000000a1"
const PARENT = "00000000-0000-4000-8000-0000000000b1"
const CERT = "00000000-0000-4000-8000-0000000000c1"
const CONSENT = "00000000-0000-4000-8000-0000000000d1"
const OLD = `${ATHLETE}/${CERT}.pdf`

const storage = new FakeStorage()

type Row = { id: string; filePath: string | null } & Record<string, unknown>
const db = {
  certs: [] as Row[],
  consents: [] as Row[],
  audits: [] as Record<string, unknown>[],
  // before: niente si salva. after: il commit c'è stato ma la risposta no
  fail: null as null | "audit" | "after-commit",
  countFails: false,
}

type Op = () => unknown
const count = (rows: () => Row[]) => async ({ where }: { where: { filePath: string } }) => {
  if (db.countFails) throw new Error("db down")
  return rows().filter((r) => r.filePath === where.filePath).length
}
const auditOp = (data: unknown): Op => () => {
  if (db.fail === "audit") throw new Error("audit failed")
  db.audits.push(...([data].flat() as Record<string, unknown>[]))
}

async function transaction(arg: Op[] | ((tx: unknown) => Promise<unknown>)) {
  const before = structuredClone([db.certs, db.consents, db.audits] as const)
  try {
    if (typeof arg === "function") {
      await arg({
        consent: {
          updateMany: async ({ where, data }: { where: { id: { in: string[] } }; data: object }) => {
            const hit = db.consents.filter((c) => where.id.in.includes(c.id) && !c.filePath)
            hit.forEach((c) => Object.assign(c, data))
            return { count: hit.length }
          },
        },
        auditLog: { createMany: async ({ data }: { data: unknown }) => auditOp(data)() },
      })
    } else for (const op of arg) op()
  } catch (error) {
    ;[db.certs, db.consents, db.audits] = before
    throw error
  }
  storage.log.push("commit")
  if (db.fail === "after-commit") throw new Error("connection lost")
}

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/auth/require-admin", () => ({ requireAdmin: async () => ({ userId: "u-admin" }) }))
vi.mock("@/lib/logging/log-error", () => ({ logError: vi.fn() }))
vi.mock("@/lib/supabase/admin-client", () => ({ createAdminClient: () => storage.client() }))
vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: (arg: Op[]) => transaction(arg),
    athlete: {
      findUnique: async () => ({
        id: ATHLETE,
        dateOfBirth: new Date("2015-01-01"),
        parentRelations: [{ parentId: PARENT }],
      }),
    },
    academicYear: { findFirst: async () => ({ label: "2026-2027" }) },
    medicalCertificate: {
      findFirst: async ({ where }: { where: { id: string } }) =>
        structuredClone(db.certs.find((c) => c.id === where.id) ?? null),
      create: ({ data }: { data: Row }): Op => () => void db.certs.push(data),
      update: ({ where, data }: { where: { id: string }; data: object }): Op => () =>
        void Object.assign(db.certs.find((c) => c.id === where.id)!, data),
      count: count(() => db.certs),
    },
    consent: {
      createMany: ({ data }: { data: Row[] }): Op => () => void db.consents.push(...data),
      count: async (args: { where: { filePath: string | null } }) =>
        args.where.filePath === null
          ? db.consents.filter((c) => !c.filePath).length
          : count(() => db.consents)(args as { where: { filePath: string } }),
    },
    auditLog: {
      create: ({ data }: { data: unknown }) => auditOp(data),
      createMany: ({ data }: { data: unknown }) => auditOp(data),
    },
  },
}))

const { createMedicalCertificate, updateMedicalCertificate } = await import("./medical-cert-actions")
const { attachConsentFile, registerConsents } = await import("./consent-actions")

const pdf = (text: string) => new File([`%PDF-1.4 ${text}`], "f.pdf", { type: "application/pdf" })

function form(fields: Record<string, string>, file: File | null): FormData {
  const fd = new FormData()
  for (const [key, value] of Object.entries(fields)) fd.append(key, value)
  if (file) fd.append("file", file)
  return fd
}
const certForm = (file: File | null) =>
  form({ type: "NON_AGONISTICO", issueDate: "2026-09-10", expiryDate: "2027-09-10" }, file)
const consentForm = () =>
  form({ kinds: "GDPR", signedOn: "2026-09-10", signedBy: PARENT }, pdf("modulo"))

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {})
  storage.reset()
  db.certs = [{ id: CERT, athleteId: ATHLETE, filePath: OLD }]
  db.consents = []
  db.audits = []
  db.fail = null
  db.countFails = false
  storage.files.set(`medical-certificates/${OLD}`, "vecchio")
})

const stored = () => [...storage.files.keys()]

describe("sostituire il file di un certificato", () => {
  it("nome nuovo, poi il database, per ultimo via il vecchio", async () => {
    expect(await updateMedicalCertificate(CERT, certForm(pdf("nuovo")))).toEqual({ ok: true })
    expect(storage.log).toEqual(["upload", "commit", "remove"])
    expect(db.certs[0].filePath).not.toBe(OLD)
    expect(stored()).toEqual([`medical-certificates/${db.certs[0].filePath}`])
    expect(db.audits[0]).toMatchObject({ action: "CERT_UPDATE", changes: { fileReplaced: true } })
  })

  it("Storage che rifiuta: errore, e il vecchio file si apre ancora", async () => {
    storage.refuse.add("upload")
    expect(await updateMedicalCertificate(CERT, certForm(pdf("nuovo")))).toMatchObject({ ok: false })
    expect(db.certs[0].filePath).toBe(OLD)
    expect(storage.files.get(`medical-certificates/${OLD}`)).toBe("vecchio")
    expect(db.audits).toEqual([])
  })

  it("database che rifiuta: resta il vecchio, il nuovo si toglie", async () => {
    db.fail = "audit"
    expect(await updateMedicalCertificate(CERT, certForm(pdf("nuovo")))).toMatchObject({ ok: false })
    expect(db.certs[0].filePath).toBe(OLD)
    expect(stored()).toEqual([`medical-certificates/${OLD}`])
  })

  it("errore dopo un commit riuscito: il file salvato non si tocca", async () => {
    db.fail = "after-commit"
    await updateMedicalCertificate(CERT, certForm(pdf("nuovo")))
    expect(stored()).toContain(`medical-certificates/${db.certs[0].filePath}`)
  })

  it("il vecchio che non si toglie non fa fallire il salvataggio", async () => {
    storage.refuse.add("remove")
    expect(await updateMedicalCertificate(CERT, certForm(pdf("nuovo")))).toEqual({ ok: true })
  })

  it("senza file nuovo non si tocca lo Storage", async () => {
    expect(await updateMedicalCertificate(CERT, certForm(null))).toEqual({ ok: true })
    expect(storage.log).toEqual(["commit"])
    expect(db.certs[0].filePath).toBe(OLD)
  })

  it("certificato nuovo con lo Storage che rifiuta: nessuna riga senza file", async () => {
    storage.refuse.add("upload")
    expect(await createMedicalCertificate(ATHLETE, certForm(pdf("x")))).toMatchObject({ ok: false })
    expect(db.certs).toHaveLength(1)
  })
})

describe("consensi: righe, audit e modulo firmato", () => {
  it("salvati insieme, con l'audit di ogni riga", async () => {
    expect(await registerConsents(ATHLETE, consentForm())).toEqual({ ok: true, data: { created: 1 } })
    expect(db.audits).toMatchObject([{ action: "CREATE", entityId: db.consents[0].id }])
    expect(stored()).toContain(`consents/${db.consents[0].filePath}`)
  })

  it("audit che fallisce: né consensi né file rimasto a metà", async () => {
    db.fail = "audit"
    expect(await registerConsents(ATHLETE, consentForm())).toMatchObject({ ok: false })
    expect(db.consents).toEqual([])
    expect(stored().filter((k) => k.startsWith("consents/"))).toEqual([])
  })

  it.each([false, true])(
    "errore dopo il salvataggio: il modulo firmato resta (database giù: %s)",
    async (countFails) => {
      db.fail = "after-commit"
      db.countFails = countFails
      await registerConsents(ATHLETE, consentForm())
      expect(stored()).toContain(`consents/${db.consents[0].filePath}`)
    },
  )

  it("«Allega modulo»: con l'audit che fallisce il consenso resta senza modulo", async () => {
    db.consents = [{ id: CONSENT, athleteId: ATHLETE, filePath: null }]
    db.fail = "audit"
    expect(
      await attachConsentFile(ATHLETE, form({ consentIds: CONSENT }, pdf("m"))),
    ).toMatchObject({ ok: false })
    expect(db.consents[0].filePath).toBeNull()

    db.fail = null
    expect(
      await attachConsentFile(ATHLETE, form({ consentIds: CONSENT }, pdf("m"))),
    ).toEqual({ ok: true, data: { attached: 1 } })
    expect(stored()).toContain(`consents/${db.consents[0].filePath}`)
  })
})
