import { beforeEach, describe, expect, it, vi } from "vitest"

import { EMAIL_WITH_ACCESS } from "@/lib/schemas/email-with-access"

// Creazione e modifica di un genitore con un Prisma finto: email e telefono
// vuoti diventano null, e chi ha già un accesso l'email non la perde.

const ID = "80f01ba8-5f62-4273-adbd-2ccb2597ac41"
const state = {
  parent: { id: ID, userId: null as string | null, email: "anna@example.it" as string | null },
  writes: [] as Record<string, unknown>[],
  existing: [] as Record<string, unknown>[],
}

// L'account con cui entra, come lo vedono Supabase e il database
const account = {
  email: "anna@example.it",
  userEmail: "anna@example.it",
  role: "PARENT",
  taken: false,
  failSave: false,
}
const audits: Record<string, unknown>[] = []

vi.mock("server-only", () => ({}))
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))
vi.mock("@/lib/auth/access-emails", () => ({ sendAccessInviteCore: async () => ({}) }))
vi.mock("@/lib/auth/require-admin", () => ({ requireAdmin: async () => ({ userId: "u-admin" }) }))
vi.mock("@/lib/audit/log-audit", () => ({ logAudit: async (row: Record<string, unknown>) => void audits.push(row),
}))
vi.mock("@/lib/auth/auth-users", () => ({
  getAuthUsersByIds: async () =>
    new Map([["u-1", { id: "u-1", email: account.email, hasPassword: true }]]),
  findAuthUserByEmail: async () => (account.taken ? { id: "altro" } : null),
}))
vi.mock("@/lib/supabase/admin-client", () => ({
  createAdminClient: () => ({
    auth: {
      admin: {
        updateUserById: async (_id: string, { email }: { email: string }) => {
          account.email = email
          return { error: null }
        },
      },
    },
  }),
}))
vi.mock("@/lib/prisma", () => {
  const write = async ({ data }: { data: Record<string, unknown> }) => {
    state.writes.push(data)
    return { id: ID }
  }
  const prisma = {
    parent: {
      findUnique: async () => state.parent,
      findFirst: async () => state.parent,
      findMany: async () => state.existing,
      create: write,
      update: write,
    },
    user: {
      findFirst: async () => null,
      findUnique: async () => ({ role: account.role }),
      update: async ({ data }: { data: { email: string } }) => {
        if (account.failSave) throw new Error("database giù")
        account.userEmail = data.email
      },
    },
    $transaction: async (run: (tx: unknown) => Promise<unknown>) => run(prisma),
  }
  return { prisma }
})

const { alignParentLoginEmail, createParent, updateParent } = await import("./actions")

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
  Object.assign(account, {
    email: "anna@example.it",
    userEmail: "anna@example.it",
    role: "PARENT",
    taken: false,
    failSave: false,
  })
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
      error: EMAIL_WITH_ACCESS.PARENT,
    })
    expect(state.writes).toEqual([])
    expect(
      await updateParent(ID, { ...VALUES, email: "nuova@example.it" }, { loginEmailConfirmed: true }),
    ).toEqual({ ok: true })
  })
})

describe("cambio email di un genitore che ha già un accesso", () => {
  const NEW = { ...VALUES, email: "Nuova@example.it" }
  const yes = { loginEmailConfirmed: true }

  beforeEach(() => {
    state.parent = { id: ID, userId: "u-1", email: "anna@example.it" }
  })

  it("senza conferma non salva niente e dice con cosa entrerebbe", async () => {
    expect(await updateParent(ID, NEW)).toMatchObject({
      ok: false,
      loginEmail: { from: "anna@example.it", to: "nuova@example.it", active: true },
    })
    expect(state.writes).toEqual([])
    expect(account.email).toBe("anna@example.it")
  })

  it("con la conferma cambiano scheda, utente e accesso, e l'audit lo dice", async () => {
    expect(await updateParent(ID, NEW, yes)).toEqual({ ok: true })
    expect(account).toMatchObject({ email: "nuova@example.it", userEmail: "nuova@example.it" })
    expect(state.writes[0]).toMatchObject({ email: "Nuova@example.it" })
    expect(audits.at(-1)).toMatchObject({
      action: "PARENT_UPDATE",
      changes: { fields: expect.arrayContaining(["email", "loginEmail"]) },
    })
  })

  it("già usata da un altro accesso: niente cambia", async () => {
    account.taken = true
    expect(await updateParent(ID, NEW, yes)).toMatchObject({
      ok: false,
      error: expect.stringContaining("già usata"),
    })
    expect([state.writes.length, account.email]).toEqual([0, "anna@example.it"])
  })

  it("il database non salva: l'accesso torna quello di prima", async () => {
    account.failSave = true
    expect(await updateParent(ID, NEW, yes)).toMatchObject({ ok: false })
    expect(account.email).toBe("anna@example.it")
  })

  it("l'account è di un admin: dalla scheda genitore non si tocca", async () => {
    account.role = "ADMIN"
    expect(await updateParent(ID, NEW, yes)).toMatchObject({ ok: false })
    expect(account.email).toBe("anna@example.it")
  })

  it("cambio solo il telefono: nessuna domanda, l'accesso non si tocca", async () => {
    account.email = "vecchia@example.it"
    expect(
      await updateParent(ID, { ...VALUES, email: "anna@example.it", phone: "" }),
    ).toEqual({ ok: true })
    expect(account.email).toBe("vecchia@example.it")
  })

  it("erano già diverse: il tasto le rimette uguali", async () => {
    account.email = "vecchia@example.it"
    expect(await alignParentLoginEmail(ID)).toEqual({ ok: true })
    expect(account.email).toBe("anna@example.it")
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
  it("codice fiscale di un altro: l'email con cui entra non si tocca", async () => {
    state.parent = { id: ID, userId: "u-1", email: "anna@example.it" }
    state.existing = [rosa]
    const values = { ...VALUES, email: "nuova@example.it", fiscalCode: rosa.fiscalCode }
    expect(await updateParent(ID, values, { loginEmailConfirmed: true })).toMatchObject({
      ok: false,
      duplicates: [{ id: rosa.id }],
    })
    expect([account.email, state.writes.length]).toEqual(["anna@example.it", 0])
  })
})
