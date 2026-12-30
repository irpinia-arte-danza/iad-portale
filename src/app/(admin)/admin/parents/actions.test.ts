import { beforeEach, describe, expect, it, vi } from "vitest"

import { PARENT_EMAIL_WITH_ACCESS } from "@/lib/schemas/parent"

// Creazione e modifica di un genitore con un Prisma finto: email e telefono
// vuoti diventano null, e chi ha già un accesso l'email non la perde.

const ID = "80f01ba8-5f62-4273-adbd-2ccb2597ac41"
const state = {
  parent: { id: ID, userId: null as string | null, email: "anna@example.it" as string | null },
  writes: [] as Record<string, unknown>[],
  existing: [] as Record<string, unknown>[],
}

vi.mock("server-only", () => ({}))
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))
vi.mock("@/lib/auth/access-emails", () => ({ sendAccessInviteCore: async () => ({}) }))
vi.mock("@/lib/auth/require-admin", () => ({ requireAdmin: async () => ({ userId: "u-admin" }) }))
vi.mock("@/lib/audit/log-audit", () => ({ logAudit: async () => {} }))
vi.mock("@/lib/prisma", () => {
  const write = async ({ data }: { data: Record<string, unknown> }) => {
    state.writes.push(data)
    return { id: ID }
  }
  return {
    prisma: { parent: { findUnique: async () => state.parent, findMany: async () => state.existing, create: write, update: write } },
  }
})

const { createParent, updateParent } = await import("./actions")

const VALUES = {
  firstName: "Anna",
  lastName: "Esposito",
  receivesEmailCommunications: true,
  remindersEnabled: true,
}

beforeEach(() => {
  state.parent = { id: ID, userId: null, email: null }
  state.writes = []
  state.existing = []
})

describe("genitore senza email né telefono", () => {
  it("si crea, con null e non con testo vuoto", async () => {
    expect(await createParent({ ...VALUES, email: "", phone: "" })).toMatchObject({ ok: true })
    expect(state.writes[0]).toMatchObject({ email: null, phone: null })
  })

  it("si modifica: aggiungo il codice fiscale", async () => {
    const result = await updateParent(ID, {
      ...VALUES,
      email: "",
      phone: "",
      fiscalCode: "SPSNNA80A41F546K",
    })
    expect(result).toEqual({ ok: true })
    expect(state.writes[0]).toMatchObject({ email: null, phone: null, fiscalCode: "SPSNNA80A41F546K" })
  })

  it("con un accesso l'email non si toglie, ma si cambia", async () => {
    state.parent = { id: ID, userId: "u-1", email: "anna@example.it" }
    expect(await updateParent(ID, { ...VALUES, email: "" })).toEqual({
      ok: false,
      error: PARENT_EMAIL_WITH_ACCESS,
    })
    expect(state.writes).toEqual([])
    expect(await updateParent(ID, { ...VALUES, email: "nuova@example.it" })).toEqual({ ok: true })
  })
})

describe("genitore che c'è già", () => {
  const rosa = {
    id: "0b9d7a55-6f3f-4a55-9a53-6f1f0f7f0001",
    firstName: "Rosa",
    lastName: "Abate",
    email: "rosa@example.com",
    phone: "+39 333 1234567",
    fiscalCode: "BTARSO80A41A509X",
    deletedAt: null as Date | null,
    athleteRelations: [
      { athleteId: "a1", relationship: "MOTHER" },
      { athleteId: "a2", relationship: "MOTHER" },
      { athleteId: "a3", relationship: "MOTHER" },
    ],
  }

  it("stessa email: si ferma e lo dice; «Crea lo stesso» crea", async () => {
    state.existing = [rosa]
    const values = { ...VALUES, email: "Rosa@Example.com" }
    expect(await createParent(values)).toMatchObject({
      ok: false,
      error: "C'è già Rosa Abate, 3 allieve.",
      duplicates: [{ id: rosa.id, matches: ["email"], inTrash: false }],
    })
    expect(state.writes).toEqual([])
    expect(await createParent(values, [rosa.id])).toMatchObject({ ok: true })
    expect(state.writes).toHaveLength(1)
  })

  it("codice fiscale nel Cestino: lo dice, e non si può forzare", async () => {
    state.existing = [{ ...rosa, deletedAt: new Date() }]
    const values = { ...VALUES, fiscalCode: rosa.fiscalCode }
    const expected = {
      ok: false,
      error: "C'è già Rosa Abate, ma è nel Cestino.",
      duplicates: [{ inTrash: true, matches: ["fiscalCode"] }],
    }
    expect(await createParent(values)).toMatchObject(expected)
    expect(await createParent(values, [rosa.id])).toMatchObject(expected)
    expect(await updateParent(ID, values)).toMatchObject(expected)
    expect(state.writes).toEqual([])
  })

  it("in modifica il proprio codice fiscale va bene", async () => {
    state.existing = [{ ...rosa, id: ID }]
    expect(await updateParent(ID, { ...VALUES, fiscalCode: rosa.fiscalCode })).toEqual({ ok: true })
  })
})
