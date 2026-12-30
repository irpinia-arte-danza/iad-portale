import { beforeEach, describe, expect, it, vi } from "vitest"

import { PARENT_EMAIL_WITH_ACCESS } from "@/lib/schemas/parent"

// Creazione e modifica di un genitore con un Prisma finto: email e telefono
// vuoti diventano null, e chi ha già un accesso l'email non la perde.

const ID = "80f01ba8-5f62-4273-adbd-2ccb2597ac41"
const state = {
  parent: { id: ID, userId: null as string | null, email: "anna@example.it" as string | null },
  writes: [] as Record<string, unknown>[],
}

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
    prisma: { parent: { findUnique: async () => state.parent, create: write, update: write } },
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
