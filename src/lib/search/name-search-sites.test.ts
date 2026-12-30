import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"

import ts from "typescript"
import { describe, expect, it } from "vitest"

// ─────────────────────────────────────────────────────────────────────────
// Nessuno cerca una persona per nome senza passare da person-search.
//
// Sei elenchi cercavano la frase intera dentro il nome o dentro il cognome:
// "Rossi Maria", scritto come nell'elenco, dava zero righe (dicembre 2026).
// Qui si legge l'albero del sorgente e si vietano i tre modi di farlo a mano:
// un filtro Prisma su un campo nome, un .includes() su un nome, un ILIKE.
// ─────────────────────────────────────────────────────────────────────────

const SRC = path.resolve(__dirname, "../..")
const RULE_FILE = path.join("lib", "search", "person-search.ts")

const NAME_FIELD = /^(firstName|lastName|athleteName|payerName)$/
const NAME_EXPRESSION =
  /(firstName|lastName|athleteName|payerName|parentName|listName\(|fullName\()/
const TEXT_FILTERS = new Set(["contains", "startsWith", "endsWith", "search"])
const TEXT_METHODS = new Set(["includes", "startsWith", "indexOf", "search"])

function keyOf(node: ts.ObjectLiteralElementLike): string | null {
  return node.name && (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name))
    ? node.name.text
    : null
}

function handMadeSearches(name: string, text: string): string[] {
  const sf = ts.createSourceFile(
    name,
    text,
    ts.ScriptTarget.Latest,
    true,
    name.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  )
  const found: string[] = []
  const add = (node: ts.Node) =>
    found.push(`${name}:${sf.getLineAndCharacterOfPosition(node.getStart()).line + 1}`)

  const visit = (node: ts.Node) => {
    if (
      ts.isPropertyAssignment(node) &&
      NAME_FIELD.test(keyOf(node) ?? "") &&
      ts.isObjectLiteralExpression(node.initializer) &&
      node.initializer.properties.some((p) => TEXT_FILTERS.has(keyOf(p) ?? ""))
    ) {
      add(node)
    }
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      TEXT_METHODS.has(node.expression.name.text) &&
      NAME_EXPRESSION.test(node.expression.expression.getText())
    ) {
      add(node)
    }
    if (
      (ts.isTemplateExpression(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
      /(first|last|athlete|payer)_name"?\s+i?like/i.test(node.getText())
    ) {
      add(node)
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return found
}

const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter(
  (f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && f !== RULE_FILE,
)

describe("ricerca per nome", () => {
  it("nessuna scritta a mano", () => {
    expect(files.length).toBeGreaterThan(300)
    const found = files.flatMap((f) =>
      handMadeSearches(f, readFileSync(path.join(SRC, f), "utf8")),
    )
    expect(found, found.join("\n")).toEqual([])
  })

  it.each([
    ["filtro Prisma", `const w = { firstName: { contains: q, mode: "insensitive" } }`],
    ["dentro una relazione", `const w = { athlete: { OR: [{ lastName: { startsWith: q } }] } }`],
    ["nome congelato", `const w = { payerName: { contains: q } }`],
    ["nel browser", `rows.filter((r) => r.athleteName.toLowerCase().includes(q))`],
    ["sul nome composto", "rows.filter((r) => listName(r).includes(q))"],
    ["SQL", "sql`select 1 from athletes where last_name ilike ${q}`"],
  ])("la trova: %s", (_, code) => {
    expect(handMadeSearches("x.ts", code)).toHaveLength(1)
  })

  it("non segnala il resto", () => {
    const ok = `
      const a = { ...nameSearchWhere(q), name: { contains: q } }
      const b = { firstName: true, lastName: "asc" }
      const c = ids.includes(row.id) && matchesName(listName(row), q)`
    expect(handMadeSearches("x.ts", ok)).toEqual([])
  })
})
