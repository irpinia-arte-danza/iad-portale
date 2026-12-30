import { beforeEach, describe, expect, it, vi } from "vitest"

// Un caricamento fatto dal referente tessere lascia nell'AuditLog (e in
// createdBy) l'id del referente, non quello di un admin.

const calls = {
  audit: [] as Record<string, unknown>[],
  created: [] as Record<string, unknown>[],
  uploads: 0,
  person: null as null | Record<string, unknown>,
}

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/auth/require-admin", () => ({ requireAdmin: vi.fn() }))
vi.mock("@/lib/auth/require-card-manager", () => ({
  requireCardUploader: async () => ({ userId: "u-referente", role: "CARD_MANAGER" }),
}))
vi.mock("@/lib/cards/import-data", () => ({
  matchCandidatesData: async () => [],
  activeCardsData: async () => [],
}))
vi.mock("@/lib/utils/file-signature", () => ({ detectMimeFromSignature: () => "application/pdf" }))
vi.mock("@/lib/pdf/extract-pdf-text", () => ({ extractPdfText: async () => ({ ok: true, text: "x" }) }))
vi.mock("@/lib/affiliations/parsers", () => ({
  cardParserFor: () => ({
    parse: () => ({
      ok: true,
      card: {
        cardNumber: "ENDAS-123",
        cardType: "A",
        cardYear: 2026,
        issueDate: new Date("2026-10-01"),
        expiryDate: new Date("2027-09-30"),
        person: calls.person,
      },
    }),
  }),
}))
vi.mock("@/lib/supabase/storage-affiliation-card", () => ({
  AFFILIATION_CARD_BUCKET: "affiliation-cards",
  uploadAffiliationCardFile: async () => {
    calls.uploads += 1
    return { filePath: "cards/x.pdf" }
  },
}))
vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: (ops: Promise<unknown>[]) => Promise.all(ops),
    athlete: {
      findFirst: async () => ({
        id: "0b0e7f0e-6c2a-4c0e-9a57-3a2f1d1c9b11",
        firstName: "Anna",
        lastName: "Prova",
        dateOfBirth: new Date("2015-04-03"),
      }),
    },
    affiliation: {
      findFirst: async () => null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        calls.created.push(data)
        return { id: "card-1" }
      },
    },
    auditLog: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        calls.audit.push(data)
        return {}
      },
    },
  },
}))

const { importCardFile } = await import("./actions")

function cardForm(extra: Record<string, string> = {}): FormData {
  const form = new FormData()
  form.set("entity", "ENDAS")
  form.set("file", new File(["%PDF-1.4"], "tessera.pdf", { type: "application/pdf" }))
  form.set("athleteId", "0b0e7f0e-6c2a-4c0e-9a57-3a2f1d1c9b11")
  for (const [key, value] of Object.entries(extra)) form.set(key, value)
  return form
}

beforeEach(() => {
  calls.audit.length = 0
  calls.created.length = 0
  calls.uploads = 0
  calls.person = null
})

describe("tessera sulla scheda di un'altra allieva", () => {
  const other = { name: "ROSSI MARIA", tokens: ["ROSSI", "MARIA"], dateOfBirth: new Date("2014-01-01"), gender: "F" }

  it("si ferma e dice i due nomi, senza caricare né scrivere niente", async () => {
    calls.person = other
    expect(await importCardFile(cardForm())).toMatchObject({
      ok: false,
      error: "Il file sembra di ROSSI MARIA, stai caricando sulla scheda di Anna Prova",
      mismatch: { fileName: "ROSSI MARIA", athleteName: "Anna Prova" },
    })
    expect([calls.uploads, calls.created.length, calls.audit.length]).toEqual([0, 0, 0])
  })

  it("con la conferma si carica, e l'audit lo segna", async () => {
    calls.person = other
    expect(await importCardFile(cardForm({ confirmMismatch: "1" }))).toMatchObject({ ok: true })
    expect(calls.audit[0]).toMatchObject({ changes: { holderMismatch: true } })
  })

  it("la sua tessera, o un'intestataria illeggibile: nessuna domanda", async () => {
    expect(await importCardFile(cardForm())).toMatchObject({ ok: true })
    calls.person = { ...other, tokens: ["PROVA", "ANNA"], dateOfBirth: new Date("2015-04-03") }
    expect(await importCardFile(cardForm())).toMatchObject({ ok: true })
    expect(calls.audit[1]).toMatchObject({ changes: { holderMismatch: false } })
  })
})

describe("caricamento dal referente tessere", () => {
  it("AuditLog e createdBy con l'id del referente", async () => {
    const result = await importCardFile(cardForm())

    expect(result).toMatchObject({ ok: true })
    expect(calls.created[0]).toMatchObject({ createdBy: "u-referente" })
    expect(calls.audit).toHaveLength(1)
    expect(calls.audit[0]).toMatchObject({
      userId: "u-referente",
      action: "CARD_IMPORT",
      entityType: "Affiliation",
    })
  })
})
