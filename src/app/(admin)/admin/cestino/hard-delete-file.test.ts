import { beforeEach, describe, expect, it, vi } from "vitest"

import { FakeStorage } from "@/lib/supabase/testing/fake-storage"

// Eliminazione definitiva di certificati e tessere: l'audit porta l'esito
// dello Storage. Se il file non si toglie, la voce resta nel Cestino.

const ID = "00000000-0000-4000-8000-0000000000c1"
const storage = new FakeStorage()
const db = { exists: true, filePath: "a1/f.pdf" as string | null, audits: [] as Record<string, unknown>[] }

const delegate = {
  findUnique: async () => ({
    id: ID,
    athleteId: "a1",
    filePath: db.filePath,
    deletedAt: new Date(),
    athlete: { firstName: "Anna", lastName: "Prova" },
  }),
  delete: async () => {
    db.exists = false
  },
}

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/auth/require-admin", () => ({ requireAdmin: async () => ({ userId: "u-admin" }) }))
vi.mock("@/lib/supabase/admin-client", () => ({ createAdminClient: () => storage.client() }))
vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: (ops: Promise<unknown>[]) => Promise.all(ops),
    medicalCertificate: delegate,
    affiliation: delegate,
    auditLog: {
      create: async ({ data }: { data: Record<string, unknown> }) => void db.audits.push(data),
    },
  },
}))

const { hardDeleteAffiliationCard, hardDeleteMedicalCertificate } = await import("./actions")

describe.each([
  ["certificato", hardDeleteMedicalCertificate, "medical-certificates"],
  ["tessera", hardDeleteAffiliationCard, "affiliation-cards"],
] as const)("%s", (_name, hardDelete, bucket) => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {})
    storage.reset()
    storage.files.set(`${bucket}/a1/f.pdf`, "pdf")
    Object.assign(db, { exists: true, filePath: "a1/f.pdf", audits: [] })
  })

  it("file tolto davvero", async () => {
    expect(await hardDelete(ID, "Anna Prova")).toEqual({ ok: true })
    expect(db.exists).toBe(false)
    expect(storage.files.size).toBe(0)
    expect(db.audits).toMatchObject([
      { changes: { hadFile: true, fileRemoved: true, fileError: null, deleted: true } },
    ])
  })

  it("Storage che rifiuta: la voce resta, e l'audit lo dice", async () => {
    storage.refuse.add("remove")
    expect(await hardDelete(ID, "Anna Prova")).toMatchObject({
      ok: false,
      error: expect.stringContaining("la voce resta nel Cestino"),
    })
    expect(db.exists).toBe(true)
    expect(db.audits).toMatchObject([
      { changes: { fileRemoved: false, fileError: "storage down", deleted: false } },
    ])
  })

  it("il file non c'era più: si elimina, senza dire «tolto»", async () => {
    storage.files.clear()
    expect(await hardDelete(ID, "Anna Prova")).toEqual({ ok: true })
    expect(db.audits).toMatchObject([{ changes: { hadFile: true, fileRemoved: false, deleted: true } }])
  })
})
