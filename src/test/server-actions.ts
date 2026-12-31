import ts from "typescript"

// ─────────────────────────────────────────────────────────────────────────
// Legge un file "use server" e dice, per ogni action esportata, con quale
// guardia comincia. Una server action è un endpoint POST: chiunque abbia una
// sessione può chiamarla, il layout dell'area non la protegge.
//
// Conta solo la PRIMA istruzione: una guardia dopo una lettura arriva tardi.
// ─────────────────────────────────────────────────────────────────────────

export type ServerAction = {
  name: string
  // "requireAdmin", "requireTeacher"…; null se non comincia con una guardia
  guard: string | null
}

const GUARD =
  /^(?:const\s+(?:\{[^}]*\}|\w+)\s*=\s*)?await (require[A-Z]\w*)\(/

type AsyncFn = { name: string; body: ts.Block }

function hasModifier(node: ts.Node, kind: ts.SyntaxKind): boolean {
  return (
    ts.canHaveModifiers(node) &&
    (ts.getModifiers(node) ?? []).some((m) => m.kind === kind)
  )
}

function isDirective(node: ts.Node | undefined): boolean {
  return (
    node !== undefined &&
    ts.isExpressionStatement(node) &&
    ts.isStringLiteral(node.expression) &&
    node.expression.text === "use server"
  )
}

function parse(source: string): ts.SourceFile {
  return ts.createSourceFile(
    "file.tsx",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  )
}

export function isServerActionFile(source: string): boolean {
  if (!source.includes("use server")) return false
  return isDirective(parse(source).statements[0])
}

// Action scritte dentro un'altra funzione, con la direttiva nel corpo: qui
// non si usano, e il controllo non le vedrebbe
export function hasInlineServerAction(source: string): boolean {
  if (!source.includes("use server")) return false
  let found = false
  const visit = (node: ts.Node) => {
    if (ts.isBlock(node) && isDirective(node.statements[0])) found = true
    ts.forEachChild(node, visit)
  }
  visit(parse(source))
  return found
}

// Le funzioni del file scritte per esteso, esportate o no
function functionsOf(sf: ts.SourceFile): Map<string, AsyncFn> {
  const out = new Map<string, AsyncFn>()
  for (const st of sf.statements) {
    if (ts.isFunctionDeclaration(st) && st.body && st.name) {
      out.set(st.name.text, { name: st.name.text, body: st.body })
    }
    if (ts.isVariableStatement(st)) {
      for (const decl of st.declarationList.declarations) {
        const init = decl.initializer
        if (
          init &&
          (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) &&
          ts.isBlock(init.body)
        ) {
          const name = decl.name.getText(sf)
          out.set(name, { name, body: init.body })
        }
      }
    }
  }
  return out
}

function guardOf(
  fn: AsyncFn | undefined,
  functions: Map<string, AsyncFn>,
  sf: ts.SourceFile,
  mayDelegate = true,
): string | null {
  const first = fn?.body.statements[0]
  if (!fn || !first) return null
  const direct = GUARD.exec(first.getText(sf))
  if (direct) return direct[1] ?? null

  // Una sola riga che passa la mano a una funzione dello stesso file
  // (`return doRestore("athlete", id)`): vale la guardia di quella
  if (
    mayDelegate &&
    fn.body.statements.length === 1 &&
    ts.isReturnStatement(first) &&
    first.expression
  ) {
    const call = ts.isAwaitExpression(first.expression)
      ? first.expression.expression
      : first.expression
    // Un argomento che è a sua volta una chiamata girerebbe prima della guardia
    if (
      ts.isCallExpression(call) &&
      ts.isIdentifier(call.expression) &&
      call.arguments.every((a) => ts.isIdentifier(a) || ts.isLiteralExpression(a))
    ) {
      return guardOf(functions.get(call.expression.text), functions, sf, false)
    }
  }
  return null
}

export function serverActionsOf(source: string): ServerAction[] {
  const sf = parse(source)
  const functions = functionsOf(sf)
  const names: string[] = []
  for (const st of sf.statements) {
    if (ts.isExportDeclaration(st)) {
      if (st.isTypeOnly) continue
      if (st.exportClause && ts.isNamedExports(st.exportClause)) {
        for (const el of st.exportClause.elements) {
          if (!el.isTypeOnly) names.push((el.propertyName ?? el.name).text)
        }
      } else names.push("export *")
      continue
    }
    if (ts.isExportAssignment(st)) {
      names.push(st.expression.getText(sf))
      continue
    }
    if (!hasModifier(st, ts.SyntaxKind.ExportKeyword)) continue
    if (ts.isFunctionDeclaration(st)) names.push(st.name?.text ?? "default")
    if (ts.isVariableStatement(st)) {
      for (const decl of st.declarationList.declarations) {
        names.push(decl.name.getText(sf))
      }
    }
  }
  // Quello che non si riesce a leggere (un'action avvolta in un'altra
  // funzione, o riesportata) risulta senza guardia: meglio un falso allarme
  return names.map((name) => ({
    name,
    guard: guardOf(functions.get(name), functions, sf),
  }))
}
