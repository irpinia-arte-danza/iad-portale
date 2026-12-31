import { readFileSync } from "node:fs"

import { beforeEach, describe, expect, it, vi } from "vitest"

// Cancellazione definitiva di un'allieva (richiesta GDPR) con tutte le sue
// relazioni. L'ordine è la sostanza: una rata si cancella prima di quello a
// cui è legata, o il CHECK sul collegamento fa saltare tutto. L'elenco dei
// modelli viene dallo schema: uno nuovo legato all'allieva fa fallire il test
// finché la procedura non lo cancella. Provata anche su Postgres (runbook).

const ID = "00000000-0000-4000-8000-0000000000a1"
const db = vi.hoisted(() => ({
  steps: [] as { model: string; where: unknown }[],
  payments: 0,
  paidSchedules: 0,
}))

vi.mock("next/cache", () => ({ revalidatePath: () => {} }))
vi.mock("@/lib/auth/require-admin", () => ({
  requireAdmin: async () => ({ userId: "u" }),
}))
vi.mock("@/lib/supabase/storage-medical-cert", () => ({
  deleteAllMedicalCertFilesForAthlete: async () => ({ removed: 0, error: null }),
  deleteMedicalCertFile: vi.fn(),
}))
vi.mock("@/lib/supabase/storage-affiliation-card", () => ({
  deleteAllAffiliationCardFilesForAthlete: async () => ({ removed: 0, error: null }),
  deleteAffiliationCardFile: vi.fn(),
}))
vi.mock("@/lib/supabase/storage-consent", () => ({ deleteConsentFiles: vi.fn() }))
vi.mock("@/lib/prisma", () => {
  const step = (model: string) => async (args: { where: unknown }) => {
    db.steps.push({ model, where: args.where })
    return { count: 1 }
  }
  const special: Record<string, Record<string, unknown>> = {
    athlete: {
      findUnique: async () => ({
        id: ID,
        firstName: "Anna",
        lastName: "Prova",
        deletedAt: new Date(),
      }),
    },
    payment: { count: async () => db.payments },
    paymentSchedule: { count: async () => db.paidSchedules },
    auditLog: { create: async () => ({}) },
  }
  const delegate = (model: string) => ({
    findMany: async () => [],
    deleteMany: step(model),
    delete: step(model),
    ...special[model],
  })
  return {
    prisma: new Proxy(
      { $transaction: (ops: Promise<unknown>[]) => Promise.all(ops) } as Record<string, unknown>,
      { get: (target, key: string) => target[key] ?? delegate(key) },
    ),
  }
})

const { hardDeleteAthlete } = await import("./actions")

const order = () => db.steps.map((s) => s.model)

describe("cancellazione definitiva di un'allieva", () => {
  beforeEach(() => Object.assign(db, { steps: [], payments: 0, paidSchedules: 0 }))

  it("prima le rate, poi assegnazioni e iscrizioni, per ultima l'allieva", async () => {
    expect(await hardDeleteAthlete(ID, "Anna Prova")).toEqual({ ok: true })
    const at = (model: string) => order().indexOf(model)
    for (const event of ["courseEnrollment", "stageEnrollment", "costumeAssignment"]) {
      expect(at("paymentSchedule")).toBeLessThan(at(event))
    }
    expect(at("costumeAssignment")).toBeLessThan(at("showcaseParticipation"))
    expect(order().at(-1)).toBe("athlete")
  })

  it("le rate sono di tutti e cinque i tipi", async () => {
    await hardDeleteAthlete(ID, "Anna Prova")
    const where = db.steps.find((s) => s.model === "paymentSchedule")?.where
    expect(where).toEqual({
      OR: [
        { athleteId: ID },
        { courseEnrollment: { athleteId: ID } },
        { stageEnrollment: { athleteId: ID } },
        { showcaseParticipation: { athleteId: ID } },
        { costumeAssignment: { participation: { athleteId: ID } } },
      ],
    })
  })

  it("ogni modello dello schema legato all'allieva viene cancellato", async () => {
    await hardDeleteAthlete(ID, "Anna Prova")
    const schema = readFileSync("prisma/schema.prisma", "utf8")
    const linked = [...schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)]
      .filter(([, , body]) => /^\s+athlete\s+Athlete\??\s+@relation/m.test(body))
      .map(([, name]) => name[0].toLowerCase() + name.slice(1))
      // Con un pagamento la cancellazione si rifiuta prima
      .filter((name) => name !== "payment")
    expect(linked.length).toBeGreaterThan(8)
    expect(order()).toEqual(expect.arrayContaining(linked))
  })

  it.each([
    ["un pagamento suo", { payments: 1 }],
    ["una rata sua pagata con quelle di una sorella", { paidSchedules: 1 }],
  ])("si rifiuta con %s", async (_label, state) => {
    Object.assign(db, state)
    expect(await hardDeleteAthlete(ID, "Anna Prova")).toMatchObject({ ok: false })
    expect(db.steps).toEqual([])
  })
})
