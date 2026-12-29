import { spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { guardProblems, nonLocalReason } from "../../scripts/guard-local-db.mjs"

// I comandi che scrivono schema o dati di prova non partono contro un
// database remoto.

const LOCALHOST = "postgresql://postgres:segreta@localhost:5432/iad_dev"
const LOOPBACK = "postgresql://postgres@127.0.0.1:5433/iad_dev"
const REMOTE =
  "postgresql://postgres.ref:segreta@pooler.example.com:6543/postgres?pgbouncer=true"

// La guardia vera, con al posto di Prisma un comando che dice di essere partito
function run(databaseUrl: string, directUrl: string) {
  return spawnSync(
    process.execPath,
    [
      join(process.cwd(), "scripts/guard-local-db.mjs"),
      process.execPath,
      "-e",
      "console.log('PARTITO'); process.exit(7)",
    ],
    {
      encoding: "utf8",
      env: { ...process.env, DATABASE_URL: databaseUrl, DIRECT_URL: directUrl },
    },
  )
}

describe("guardia sul database locale", () => {
  it.each([
    ["localhost", LOCALHOST],
    ["127.0.0.1", LOOPBACK],
  ])("%s: il comando parte, e il suo codice di uscita torna", (_, url) => {
    const result = run(url, url)
    expect(result.stdout).toContain("PARTITO")
    expect(result.status).toBe(7)
  })

  it("host remoto: esce con errore prima del comando, e spiega", () => {
    const result = run(REMOTE, REMOTE)
    expect(result.status).toBe(1)
    expect(result.stdout).not.toContain("PARTITO")
    expect(result.stderr).toContain("pooler.example.com")
    expect(result.stderr).toContain("npm run db:deploy")
    expect(result.stderr).not.toContain("segreta")
  })

  it("basta che sia remota DIRECT_URL, quella che usano le migration", () => {
    const result = run(LOCALHOST, REMOTE)
    expect(result.status).toBe(1)
    expect(result.stdout).not.toContain("PARTITO")
  })

  it("non si aggira", () => {
    expect(guardProblems({})).toHaveLength(2)
    for (const url of [
      "",
      "localhost",
      "postgresql://localhost.example.com/db",
      "postgresql://localhost@db.example.com/db",
      "postgresql://localhost/db?host=db.example.com",
    ]) {
      expect(nonLocalReason(url), url).not.toBeNull()
    }
  })
})

describe("script di package.json", () => {
  const { scripts } = JSON.parse(
    readFileSync(join(process.cwd(), "package.json"), "utf8"),
  ) as { scripts: Record<string, string> }

  it("i comandi che scrivono nel database passano dalla guardia, tranne db:deploy", () => {
    const writers = Object.entries(scripts).filter(([, command]) =>
      /prisma (migrate (dev|reset|deploy|resolve)|db (push|execute|seed))/.test(command),
    )
    expect(writers.map(([name]) => name).sort()).toEqual([
      "db:deploy",
      "db:migrate",
      "db:seed",
    ])
    for (const name of ["db:migrate", "db:seed"]) {
      expect(scripts[name], name).toContain("node scripts/guard-local-db.mjs prisma")
    }
  })
})
