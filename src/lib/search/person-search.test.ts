import { describe, expect, it } from "vitest"

import {
  isSearchable,
  mergeHits,
  nameSearchWhere,
  searchTerms,
  type AthleteHit,
  type ParentHit,
} from "./person-search"

// Le grafie con cui una parola viene cercata nel nome e nel cognome
const spellings = (where: ReturnType<typeof nameSearchWhere>) =>
  where!.AND.map((clause) => [
    ...new Set(
      clause.OR.map((c) => (c.firstName ?? c.lastName)!.contains),
    ),
  ])

describe("query della ricerca", () => {
  it("una parola sola cerca nel nome e nel cognome", () => {
    expect(nameSearchWhere("rss")).toEqual({
      AND: [
        {
          OR: [
            { firstName: { contains: "rss", mode: "insensitive" } },
            { lastName: { contains: "rss", mode: "insensitive" } },
          ],
        },
      ],
    })
  })

  it("nome e cognome in qualsiasi ordine danno la stessa query", () => {
    const [rossi, maria] = nameSearchWhere("Rossi Maria")!.AND
    expect(nameSearchWhere("Maria Rossi")).toEqual({ AND: [maria, rossi] })
  })

  it("una parola si cerca con e senza accenti", () => {
    expect(spellings(nameSearchWhere("Noè"))).toEqual([
      ["Noe", "Noè", "Nòe", "Nóe", "Nöe", "Noé", "Noë"],
    ])
    expect(spellings(nameSearchWhere("Noe"))[0]).toContain("Noè")
    // Due accenti: resta la parola com'è scritta
    expect(spellings(nameSearchWhere("Désirée"))[0]).toContain("Désirée")
    expect(spellings(nameSearchWhere("D’Amico"))[0]).toEqual(
      expect.arrayContaining(["D'Amico", "D’Amico"]),
    )
  })

  it("al massimo cinque parole e sessanta caratteri: il resto si scarta", () => {
    expect(searchTerms("a b c d e f g")).toEqual(["a", "b", "c", "d", "e"])
    const lunga = "x".repeat(70)
    expect(searchTerms(lunga)).toEqual(["x".repeat(60)])
    // Il taglio a 60 avviene prima di contare le parole
    expect(searchTerms(`${"Rossi ".repeat(12)}Maria`)).toHaveLength(5)
  })

  it("spazi doppi, a capo e spazi ai bordi non contano", () => {
    expect(searchTerms("  Rossi   Maria \n")).toEqual(["Rossi", "Maria"])
    expect(nameSearchWhere(" Rossi  Maria ")).toEqual(
      nameSearchWhere("Rossi Maria"),
    )
  })

  it("le maiuscole non contano: la query è sempre insensitive", () => {
    const where = nameSearchWhere("ROSSI")!
    for (const clause of where.AND) {
      for (const field of clause.OR) {
        expect(Object.values(field)[0].mode).toBe("insensitive")
      }
    }
  })

  it("sotto i due caratteri non si interroga il database", () => {
    expect(isSearchable("r")).toBe(false)
    expect(isSearchable(" r ")).toBe(false)
    expect(isSearchable("ro")).toBe(true)
    expect(nameSearchWhere("r")).toBeNull()
    expect(nameSearchWhere("   ")).toBeNull()
    expect(nameSearchWhere("")).toBeNull()
  })
})

describe("risultati", () => {
  const athlete = (n: number): AthleteHit => ({
    kind: "athlete",
    id: `a${n}`,
    name: `Allieva ${n}`,
    age: 10,
    course: "Moderno 2h",
    certificateMissing: false,
    overdue: false,
  })
  const parent = (n: number): ParentHit => ({
    kind: "parent",
    id: `p${n}`,
    name: `Genitore ${n}`,
    athletes: ["Allieva 1"],
    whatsappHref: null,
  })

  it("non più di otto, allieve e genitori alternati", () => {
    const hits = mergeHits(
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(athlete),
      [1, 2, 3].map(parent),
    )
    expect(hits).toHaveLength(8)
    expect(hits.filter((h) => h.kind === "parent")).toHaveLength(3)
  })

  it("se da una parte non c'è niente, l'altra riempie l'elenco", () => {
    expect(mergeHits([1, 2, 3].map(athlete), [])).toHaveLength(3)
    expect(
      mergeHits([], [1, 2, 3, 4, 5, 6, 7, 8, 9].map(parent)),
    ).toHaveLength(8)
  })

  it("niente dati sensibili nel risultato", () => {
    const vietati = [
      "fiscalCode",
      "codiceFiscale",
      "notes",
      "medicalNotes",
      "instructorNotes",
      "email",
      "phone",
      "dateOfBirth",
      "residenceStreet",
    ]
    for (const hit of [athlete(1), parent(1)] as const) {
      // Sul valore serializzato: vale anche per quello che arriva al browser
      const serialized = JSON.stringify(hit)
      for (const key of vietati) {
        expect(Object.keys(hit), `${hit.kind}.${key}`).not.toContain(key)
        expect(serialized, `${hit.kind}.${key}`).not.toContain(`"${key}"`)
      }
    }
  })
})
