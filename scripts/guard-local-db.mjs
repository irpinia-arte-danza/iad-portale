// ─────────────────────────────────────────────────────────────────────────
// Guardia dei comandi Prisma che scrivono nel database (schema con db:migrate,
// dati di prova con db:seed): li lascia partire solo contro un Postgres locale.
//
//   dotenv -e .env.local -- node scripts/guard-local-db.mjs prisma migrate dev
//
// .env.local può puntare alla produzione, e lì `migrate dev` applicherebbe
// migration non riviste o proporrebbe di azzerare il database. Verso la
// produzione c'è solo `npm run db:deploy`.
//
// Si controlla anche DIRECT_URL: è quella che Prisma usa per le migration
// (directUrl in schema.prisma), DATABASE_URL da sola non basta.
// ─────────────────────────────────────────────────────────────────────────
import { spawnSync } from "node:child_process"
import { realpathSync } from "node:fs"
import { pathToFileURL } from "node:url"

const LOCAL_HOSTS = ["localhost", "127.0.0.1"]
const CHECKED_VARS = ["DATABASE_URL", "DIRECT_URL"]

/**
 * Perché l'indirizzo non è un database locale; null se lo è. Il motivo non
 * contiene mai l'indirizzo intero: dentro c'è la password.
 *
 * @param {string | undefined} value
 * @returns {string | null}
 */
export function nonLocalReason(value) {
  if (!value) return "non è impostata"
  let url
  try {
    url = new URL(value)
  } catch {
    return "non è un indirizzo valido"
  }
  if (url.protocol !== "postgresql:" && url.protocol !== "postgres:") {
    return "non è un indirizzo Postgres"
  }
  if (!LOCAL_HOSTS.includes(url.hostname)) {
    return `punta a ${url.hostname || "un host non indicato"}`
  }
  // «?host=» nella query vince sull'host dell'indirizzo
  if (url.searchParams.has("host") || url.searchParams.has("hostaddr")) {
    return "indica un altro host nei parametri"
  }
  return null
}

/**
 * @param {Record<string, string | undefined>} env
 * @returns {string[]}
 */
export function guardProblems(env) {
  return CHECKED_VARS.flatMap((name) => {
    const reason = nonLocalReason(env[name])
    return reason ? [`${name} ${reason}`] : []
  })
}

function main() {
  const [command, ...args] = process.argv.slice(2)
  if (!command) {
    console.error("Uso: node scripts/guard-local-db.mjs <comando> [argomenti]")
    process.exit(1)
  }

  const problems = guardProblems(process.env)
  if (problems.length > 0) {
    console.error(
      [
        "",
        "✖ Comando fermato: scrive nel database, e questo non è locale.",
        ...problems.map((p) => `  - ${p}`),
        "",
        "  Si lavora su un Postgres locale (localhost o 127.0.0.1), per esempio:",
        '    export DATABASE_URL="postgresql://postgres@localhost:5432/iad_dev"',
        '    export DIRECT_URL="$DATABASE_URL"',
        "    npm run db:migrate -- --name nome_della_modifica   (oppure db:seed)",
        "",
        "  Le variabili esportate vincono su .env.local.",
        "  Per applicare in produzione le migration già riviste: npm run db:deploy",
        "",
      ].join("\n"),
    )
    process.exit(1)
  }

  const result = spawnSync(command, args, { stdio: "inherit" })
  if (result.error) {
    console.error(`✖ ${command}: ${result.error.message}`)
    process.exit(1)
  }
  process.exit(result.status ?? 1)
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main()
}
