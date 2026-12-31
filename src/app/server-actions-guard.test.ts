import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"

import { describe, expect, it } from "vitest"

import {
  hasInlineServerAction,
  isServerActionFile,
  serverActionsOf,
} from "@/test/server-actions"

// ─────────────────────────────────────────────────────────────────────────
// Ogni server action comincia con la guardia del suo ruolo, scritture
// comprese. Le letture dell'area admin (queries.ts) le controlla
// (admin)/admin-queries-guard.test.ts.
//
// Il ruolo giusto lo dice la cartella. Chi fa eccezione sta scritto qui sotto
// per nome, con il perché: un'action nuova senza guardia fa fallire il test.
// ─────────────────────────────────────────────────────────────────────────

const SRC = path.resolve(__dirname, "..")

const GUARD_BY_FOLDER: [folder: string, guard: string][] = [
  ["app/(admin)/", "requireAdmin"],
  ["app/(teacher)/", "requireTeacher"],
  ["app/(parent)/", "requirePortalAccess"],
  ["app/(card-manager)/", "requireCardManager"],
  // Il secondo fattore: chi è qui non lo ha ancora superato
  ["app/(account)/imposta-2fa/", "requireAdminFirstFactor"],
  ["app/(account)/verifica-2fa/", "requireAdminFirstFactor"],
]

// `file → action`: la guardia attesa, o null se non può averne una
const EXCEPTIONS: Record<string, string | null> = {
  // Le tessere le carica anche il referente dell'ente
  "app/(admin)/admin/tessere/actions.ts → previewCardImport": "requireCardUploader",
  "app/(admin)/admin/tessere/actions.ts → importCardFile": "requireCardUploader",
  // Prima dell'accesso, o per uscire: non c'è ancora (o non serve) un ruolo
  "app/(public)/login/actions.ts → login": null,
  "app/(public)/login/actions.ts → logout": null,
  "app/(public)/password-dimenticata/actions.ts → requestPasswordReset": null,
  // Password scelta da qualunque ruolo: guardano da sé la propria sessione
  "app/(account)/imposta-password/actions.ts → sessionFromRecentLink": null,
  "app/(account)/imposta-password/actions.ts → currentPasswordRequired": null,
  "app/(account)/imposta-password/actions.ts → setOwnPassword": null,
}

function expectedGuard(file: string, action: string): string | null | undefined {
  const key = `${file} → ${action}`
  if (key in EXCEPTIONS) return EXCEPTIONS[key]
  return GUARD_BY_FOLDER.find(([folder]) => file.startsWith(folder))?.[1]
}

const sources = readdirSync(SRC, { withFileTypes: true, recursive: true })
  .filter(
    (e) => e.isFile() && /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name),
  )
  .map((e) => path.join(e.parentPath, e.name))
  .map((file) => ({
    file: path.relative(SRC, file).split(path.sep).join("/"),
    source: readFileSync(file, "utf8"),
  }))

const actions = sources
  .filter(({ source }) => isServerActionFile(source))
  .flatMap(({ file, source }) =>
    serverActionsOf(source).map((action) => ({ file, ...action })),
  )

describe("guardie delle server action", () => {
  it("ogni action esportata comincia con la guardia del suo ruolo", () => {
    expect(actions.length).toBeGreaterThan(130)
    const offenders = actions
      .filter((a) => a.guard !== expectedGuard(a.file, a.name))
      .map(
        (a) =>
          `${a.file} → ${a.name}: attesa ${expectedGuard(a.file, a.name) ?? "un'eccezione scritta"}, trovata ${a.guard ?? "nessuna"}`,
      )
    expect(offenders, offenders.join("\n")).toEqual([])
  })

  it("nessuna eccezione rimasta per un'action che non c'è più", () => {
    const known = new Set(actions.map((a) => `${a.file} → ${a.name}`))
    expect(Object.keys(EXCEPTIONS).filter((key) => !known.has(key))).toEqual([])
  })

  it("nessuna action scritta dentro un componente", () => {
    expect(
      sources.filter((s) => hasInlineServerAction(s.source)).map((s) => s.file),
    ).toEqual([])
  })
})

describe("il controllo vede quello che deve", () => {
  const guards = (body: string) =>
    serverActionsOf(`"use server"\n${body}`).map((a) => a.guard)

  it("guardia in testa, anche con il risultato", () => {
    expect(
      guards(`
        export async function a() { await requireAdmin(); return 1 }
        export async function b() { const { userId } = await requireTeacher(); return userId }
        export const c = async () => { await requireAdmin() }
      `),
    ).toEqual(["requireAdmin", "requireTeacher", "requireAdmin"])
  })

  it("guardia mancante, in ritardo o nascosta", () => {
    expect(
      guards(`
        export async function a() { return prisma.x.delete() }
        export async function b() { await prisma.x.delete(); await requireAdmin() }
        export const c = wrap(async () => { await requireAdmin() })
        export async function d() { requireAdmin(); return 1 }
      `),
    ).toEqual([null, null, null, null])
  })

  it("passare la mano a una funzione del file vale la sua guardia", () => {
    expect(
      guards(`
        async function core(id) { await requireAdmin(); return id }
        async function open(id) { return id }
        export async function a(id) { return core(id) }
        export async function b(id) { return open(id) }
        export async function c(id) { return core(await erase(id)) }
      `),
    ).toEqual(["requireAdmin", null, null])
  })

  it("le riesportazioni si guardano, i tipi no", () => {
    expect(
      serverActionsOf(`
        "use server"
        export type { X } from "./x"
        export type Y = string
        export { z } from "./z"
      `),
    ).toEqual([{ name: "z", guard: null }])
  })
})
