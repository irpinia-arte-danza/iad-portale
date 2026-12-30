import { beforeEach, describe, expect, it, vi } from "vitest"

import { matchesName } from "@/lib/search/person-search"
import { listName } from "@/lib/utils/person-name"

// Ogni elenco, con le sue query vere e un Prisma finto che tiene da parte il
// `where`: il filtro si applica qui a righe finte. Cerco una persona come è
// scritta in elenco e la sua riga deve uscire, solo la sua.

type Json = Record<string, unknown>
const calls: { model: string; where: Json }[] = []

vi.mock("@/lib/auth/require-admin", () => ({
  requireAdmin: async () => ({ userId: "u-admin" }),
}))
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))
vi.mock("@/lib/prisma", () => ({
  prisma: new Proxy(
    { $queryRaw: async () => [] },
    {
      get: (target, model: string) =>
        model in target
          ? Reflect.get(target, model)
          : {
              findMany: async (args?: { where?: Json }) => {
                calls.push({ model, where: args?.where ?? {} })
                return []
              },
              findFirst: async () => null,
              findUnique: async () => null,
              count: async () => 0,
              groupBy: async () => [],
              aggregate: async () => ({ _count: { _all: 0 }, _sum: { amountCents: 0 } }),
            },
    },
  ),
}))

// Il poco di Prisma che questi `where` usano. ILIKE distingue gli accenti,
// come Postgres.
function matches(row: unknown, where: Json): boolean {
  return Object.entries(where).every(([key, cond]) => {
    if (cond === undefined) return true
    if (key === "AND") return [cond].flat().every((w) => matches(row, w as Json))
    if (key === "OR") return (cond as Json[]).some((w) => matches(row, w))
    if (key === "NOT") return ![cond].flat().every((w) => matches(row, w as Json))
    const value = (row as Json | null)?.[key] ?? null
    if (cond === null || typeof cond !== "object") return value === cond
    const c = cond as Json
    if ("contains" in c) {
      expect(c.mode).toBe("insensitive")
      return (
        typeof value === "string" &&
        value.toLowerCase().includes(String(c.contains).toLowerCase())
      )
    }
    if ("some" in c) return ((value ?? []) as unknown[]).some((v) => matches(v, c.some as Json))
    if ("not" in c) return value !== c.not
    if ("in" in c) return (c.in as unknown[]).includes(value)
    if ("gte" in c || "lte" in c || "lt" in c) return true
    return value !== null && matches(value, c)
  })
}

const PEOPLE = [
  { firstName: "Giorgia", lastName: "Zoina" },
  { firstName: "Giorgia", lastName: "Abate" },
  { firstName: "Nicolò", lastName: "Zoina" },
  { firstName: "Maria Pia", lastName: "Dello Buono" },
  { firstName: "Chiara", lastName: "D\u2019Amico" },
]

// Cosa scrivo → chi deve uscire
const CASES: [string, string, string[]][] = [
  ["Cognome Nome", "Zoina Giorgia", ["Zoina Giorgia"]],
  ["Nome Cognome", "Giorgia Zoina", ["Zoina Giorgia"]],
  ["parziale", "zoi gio", ["Zoina Giorgia"]],
  ["una parola", "giorgia", ["Zoina Giorgia", "Abate Giorgia"]],
  ["accento scritto", "Zoina Nicolò", ["Zoina Nicolò"]],
  ["accento dimenticato", "Zoina Nicolo", ["Zoina Nicolò"]],
  ["accento di troppo", "Zoinà Giorgia", ["Zoina Giorgia"]],
  ["cognome doppio", "Dello Buono", ["Dello Buono Maria Pia"]],
  ["cognome doppio e nome", "Dello Buono Maria Pia", ["Dello Buono Maria Pia"]],
  ["nome e cognome doppio", "Maria Pia Dello Buono", ["Dello Buono Maria Pia"]],
  ["apostrofo dritto", "D'Amico Chiara", ["D\u2019Amico Chiara"]],
  ["nessuno", "Zoina Chiara", []],
]

const ids = new Map(PEOPLE.map((p, i) => [p, `id-${i}`]))
const person = (p: (typeof PEOPLE)[number]) => ({
  ...p,
  id: ids.get(p),
  deletedAt: null,
  status: "ENROLLED",
  email: null,
})

type List = {
  model: string
  run: (search: string) => Promise<unknown>
  row: (p: (typeof PEOPLE)[number]) => unknown
}

const LISTS: Record<string, List> = {
  Scadenze: {
    model: "paymentSchedule",
    run: async (search) =>
      (await import("./scadenze/queries")).getScadenze({ stato: "TUTTE", search }),
    row: (p) => ({
      status: "DUE",
      deletedAt: null,
      courseEnrollmentId: "e",
      athlete: null,
      courseEnrollment: {
        deletedAt: null,
        course: { deletedAt: null, isActive: true },
        athlete: { ...person(p), parentRelations: [] },
      },
    }),
  },
  "Scadenze, dal genitore": {
    model: "paymentSchedule",
    run: async (search) =>
      (await import("./scadenze/queries")).getScadenze({ stato: "TUTTE", search }),
    row: (p) => ({
      status: "DUE",
      deletedAt: null,
      courseEnrollmentId: "e",
      athlete: null,
      courseEnrollment: {
        deletedAt: null,
        course: { deletedAt: null, isActive: true },
        athlete: {
          ...person({ firstName: "Zzz", lastName: "Zzz" }),
          parentRelations: [{ parent: person(p) }],
        },
      },
    }),
  },
  Pagamenti: {
    model: "payment",
    run: async (search) => (await import("./payments/queries")).listPayments({ search }),
    row: (p) => ({ deletedAt: null, athlete: person(p) }),
  },
  Allieve: {
    model: "athlete",
    run: async (search) => (await import("./athletes/queries")).listAthletes({ search }),
    row: person,
  },
  Genitori: {
    model: "parent",
    run: async (search) => (await import("./parents/queries")).listParents({ search }),
    row: (p) => ({ ...person(p), athleteRelations: [] }),
  },
  "Genitori, dal nome di una figlia": {
    model: "parent",
    run: async (search) => (await import("./parents/queries")).listParents({ search }),
    row: (p) => ({
      ...person({ firstName: "Zzz", lastName: "Zzz" }),
      athleteRelations: [{ athlete: person(p) }],
    }),
  },
  Insegnanti: {
    model: "teacher",
    run: async (search) => (await import("./teachers/queries")).listTeachers({ search }),
    row: person,
  },
  "Collega genitore": {
    model: "parent",
    run: async (search) =>
      (await import("./athletes/guardians-actions")).searchParentsForLinking(
        "80f01ba8-5f62-4273-adbd-2ccb2597ac41",
        search,
      ),
    row: (p) => ({ ...person(p), athleteRelations: [] }),
  },
  // Sulla ricevuta il nome è una stringa sola, "Nome Cognome"
  Ricevute: {
    model: "receipt",
    run: async (search) =>
      (await import("./receipts/queries")).listReceipts({ year: 2026, search }),
    row: (p) => ({
      id: "r",
      issueDate: new Date(),
      receiptNumber: "IAD/1",
      athleteName: `${p.firstName} ${p.lastName}`,
      payerName: null,
    }),
  },
}

describe.each(Object.entries(LISTS))("%s", (_, list) => {
  beforeEach(() => {
    calls.length = 0
  })

  it.each(CASES)("%s: «%s»", async (_label, query, expected) => {
    await list.run(query)
    const where = calls.filter((c) => c.model === list.model).map((c) => c.where)
    // La query dell'elenco è quella che contiene la ricerca
    const listWhere = where.find((w) => JSON.stringify(w).includes("contains"))
    expect(listWhere).toBeDefined()
    const found = PEOPLE.filter((p) => matches(list.row(p), listWhere!))
    expect(found.map(listName)).toEqual(expected)
  })
})

describe("Genitori: figlia nel Cestino", () => {
  it("non fa trovare il genitore", async () => {
    calls.length = 0
    await LISTS.Genitori.run("Zoina Giorgia")
    const parent = {
      ...person({ firstName: "Zzz", lastName: "Zzz" }),
      athleteRelations: [
        { athlete: { ...person(PEOPLE[0]), deletedAt: new Date() } },
      ],
    }
    expect(matches(parent, calls[0].where)).toBe(false)
  })
})

// Iscrizione a stage e saggio, certificati: le righe sono già nel browser
describe("elenchi filtrati nel browser", () => {
  it.each(CASES)("%s: «%s»", (_label, query, expected) => {
    expect(PEOPLE.filter((p) => matchesName(listName(p), query)).map(listName)).toEqual(expected)
  })

  it("senza ricerca passano tutte", () => {
    expect(PEOPLE.every((p) => matchesName(listName(p), "  "))).toBe(true)
  })
})
