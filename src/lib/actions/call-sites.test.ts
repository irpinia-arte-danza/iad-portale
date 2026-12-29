import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"

import ts from "typescript"
import { describe, expect, it } from "vitest"

// ─────────────────────────────────────────────────────────────────────────
// Nel browser una server action si chiama solo dentro callAction.
//
// Una chiamata nuda, quando cade la rete, porta via la pagina con i dati
// scritti o lascia la rotella accesa (dicembre 2026: 69 chiamate). Qui si
// legge l'albero del sorgente: ogni volta che un file che gira nel browser
// nomina una funzione importata da un modulo "use server", quel nome deve
// stare dentro gli argomenti di callAction(…). Vale anche per le action
// passate come valore (una mappa, una prop, useActionState): anche quelle
// finirebbero chiamate senza rete sotto.
//
// Gira nel browser un file con "use client" e tutto quello che importa.
//
// Con callAction si usa useActionPending e non useTransition: una richiesta
// appesa terrebbe acceso isPending anche dopo il timeout.
// ─────────────────────────────────────────────────────────────────────────

const SRC = path.resolve(__dirname, "../..")

type Sources = Map<string, ts.SourceFile>

function parse(file: string, text: string): ts.SourceFile {
  return ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  )
}

function hasDirective(sf: ts.SourceFile, directive: string): boolean {
  for (const st of sf.statements) {
    if (!ts.isExpressionStatement(st) || !ts.isStringLiteral(st.expression)) return false
    if (st.expression.text === directive) return true
  }
  return false
}

function resolveImport(sources: Sources, from: string, spec: string): string | null {
  const base = spec.startsWith("@/")
    ? path.join(SRC, spec.slice(2))
    : spec.startsWith(".")
      ? path.resolve(path.dirname(from), spec)
      : null
  if (!base) return null
  return (
    [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")].find((f) =>
      sources.has(f),
    ) ?? null
  )
}

// I moduli importati o riesportati davvero (non solo i tipi)
function importsOf(sf: ts.SourceFile): Array<{ spec: string; clause?: ts.ImportClause }> {
  return sf.statements.flatMap((st) => {
    if (ts.isImportDeclaration(st) && ts.isStringLiteral(st.moduleSpecifier)) {
      if (st.importClause?.isTypeOnly) return []
      return [{ spec: st.moduleSpecifier.text, clause: st.importClause }]
    }
    if (
      ts.isExportDeclaration(st) &&
      !st.isTypeOnly &&
      st.moduleSpecifier &&
      ts.isStringLiteral(st.moduleSpecifier)
    ) {
      return [{ spec: st.moduleSpecifier.text }]
    }
    return []
  })
}

function browserFiles(sources: Sources): Set<string> {
  const seen = new Set<string>()
  const queue = [...sources].filter(([, sf]) => hasDirective(sf, "use client")).map(([f]) => f)
  while (queue.length > 0) {
    const file = queue.pop()!
    const sf = sources.get(file)!
    if (seen.has(file) || hasDirective(sf, "use server")) continue
    seen.add(file)
    for (const { spec } of importsOf(sf)) {
      const target = resolveImport(sources, file, spec)
      if (target) queue.push(target)
    }
  }
  return seen
}

function insideCallAction(node: ts.Node): boolean {
  for (let child = node, p = node.parent; p; child = p, p = p.parent) {
    if (
      ts.isCallExpression(p) &&
      p.expression.getText() === "callAction" &&
      p.arguments.some((arg) => arg === child)
    ) {
      return true
    }
  }
  return false
}

function check(sources: Sources): { naked: string[]; wrapped: number } {
  const naked: string[] = []
  let wrapped = 0
  for (const file of browserFiles(sources)) {
    const sf = sources.get(file)!
    const where = (node: ts.Node) =>
      `${path.relative(SRC, file)}:${sf.getLineAndCharacterOfPosition(node.getStart()).line + 1}`
    const isServerModule = (spec: string) => {
      const target = resolveImport(sources, file, spec)
      return target !== null && hasDirective(sources.get(target)!, "use server")
    }

    const actions = new Set<string>()
    for (const { spec, clause } of importsOf(sf)) {
      if (!isServerModule(spec)) continue
      if (clause?.name) actions.add(clause.name.text)
      const bindings = clause?.namedBindings
      if (bindings && ts.isNamespaceImport(bindings)) actions.add(bindings.name.text)
      if (bindings && ts.isNamedImports(bindings)) {
        for (const el of bindings.elements) if (!el.isTypeOnly) actions.add(el.name.text)
      }
    }

    const visit = (node: ts.Node) => {
      if (ts.isImportDeclaration(node) || ts.isTypeNode(node)) return
      if (ts.isIdentifier(node) && actions.has(node.text)) {
        if (insideCallAction(node)) wrapped += 1
        else naked.push(`${where(node)} → ${node.text}`)
      }
      if (
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword &&
        ts.isStringLiteral(node.arguments[0]) &&
        isServerModule(node.arguments[0].text)
      ) {
        naked.push(`${where(node)} → import() di un modulo "use server"`)
      }
      if (
        actions.size > 0 &&
        ts.isCallExpression(node) &&
        /^(React\.)?useTransition$/.test(node.expression.getText())
      ) {
        naked.push(`${where(node)} → useTransition invece di useActionPending`)
      }
      ts.forEachChild(node, visit)
    }
    visit(sf)
  }
  return { naked, wrapped }
}

function repoSources(): Sources {
  return new Map(
    readdirSync(SRC, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
      .map((f) => path.join(SRC, f))
      .filter((f) => existsSync(f) && statSync(f).isFile())
      .map((f) => [f, parse(f, readFileSync(f, "utf8"))]),
  )
}

describe("server action chiamate dal browser", () => {
  it("tutte dentro callAction", () => {
    const { naked, wrapped } = check(repoSources())
    expect(naked, naked.join("\n")).toEqual([])
    // Se il controllo smette di trovarle, non deve passare in silenzio
    expect(wrapped).toBeGreaterThan(120)
  })

  // Il controllo stesso, su sorgenti finti
  const run = (client: string, extra: Record<string, string> = {}) =>
    check(
      new Map(
        Object.entries({
          "actions.ts": `"use server"\nexport async function save() {}`,
          "form.tsx": client,
          ...extra,
        }).map(([name, text]) => {
          const file = path.join(SRC, name)
          return [file, parse(file, text)]
        }),
      ),
    ).naked

  const head = `"use client"\nimport { save } from "./actions"\n`

  it.each([
    ["chiamata nuda", `${head}async function f() { await save() }`],
    ["passata come valore", `${head}const map = { a: save }`],
    ["prop di un form", `${head}const x = <form action={save} />`],
    ["promessa non attesa", `${head}save().then(() => {})`],
    ["import con un altro nome", `"use client"\nimport { save as s } from "./actions"\ns()`],
    ["import del modulo intero", `"use client"\nimport * as a from "./actions"\na.save()`],
    ["import()", `"use client"\nconst m = import("./actions")`],
    ["useTransition", `${head}useTransition(); callAction(() => save())`],
  ])("la trova: %s", (_, code) => {
    expect(run(code)).toHaveLength(1)
  })

  it("la trova in un modulo senza direttiva importato da un componente client", () => {
    expect(
      run(`"use client"\nimport { helper } from "./helper"\nhelper()`, {
        "helper.ts": `import { save } from "./actions"\nexport const helper = () => save()`,
      }),
    ).toEqual(["helper.ts:2 → save"])
  })

  it("non segnala quelle giuste, i tipi e i componenti server", () => {
    expect(run(`${head}callAction(() => save())`)).toEqual([])
    expect(run(`${head}callAction(async () => ({ ok: true, data: await save() }))`)).toEqual([])
    expect(run(`"use client"\nimport type { save } from "./actions"`)).toEqual([])
    expect(run(`import { save } from "./actions"\nsave()`)).toEqual([])
  })
})
