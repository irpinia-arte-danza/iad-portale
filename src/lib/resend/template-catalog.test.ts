import { readFileSync } from "node:fs"

import type { EmailCategory } from "@prisma/client"
import { describe, expect, it } from "vitest"

import {
  exampleVars,
  markUnknownPlaceholders,
  templateProblem,
  templateVariables,
} from "./template-catalog"
import { originalTemplate, TEMPLATE_ORIGINALS } from "./template-originals"
import { substituteVariables } from "./template-vars"

const ref = (slug: string, category: EmailCategory = "PROMEMORIA") => ({ slug, category })
const reminder = ref("sollecito-scadenza", "SOLLECITO")
const text = (bodyHtml: string, bodyText = "") => ({ subject: "S", bodyHtml, bodyText })

describe("testi di partenza", () => {
  it.each(Object.keys(TEMPLATE_ORIGINALS))("%s usa solo le sue variabili", (slug) => {
    const original = originalTemplate(slug)!
    expect(templateProblem(original, ref(slug))).toBeNull()
    for (const part of [original.subject, original.bodyHtml, original.bodyText ?? ""]) {
      expect(substituteVariables(part, exampleVars(ref(slug)))).not.toMatch(/[{}]/)
    }
  })

  it("la migration dello scaduto inserisce lo stesso testo, e aggiunge soltanto", () => {
    const sql = readFileSync(
      "prisma/migrations/20261231090000_cert_expired_email_template/migration.sql",
      "utf-8",
    )
    const { subject, bodyHtml, bodyText } = TEMPLATE_ORIGINALS["certificato-scaduto"]
    for (const part of [subject, bodyHtml, bodyText]) {
      expect(sql).toContain(`'${part.replace(/'/g, "''")}'`)
    }
    expect(sql).toContain("ON CONFLICT (slug) DO NOTHING")
    expect(sql).not.toMatch(/\b(UPDATE|DELETE|ALTER|DROP)\b/)
  })
})

describe("templateProblem", () => {
  it("indica la variabile che non esiste e dov'è", () => {
    expect(templateProblem(text("<p>{nome_sbagliato} {importo}</p>"), reminder)).toBe(
      "Email: «{nome_sbagliato}» non è una variabile di questo testo. Usa quelle dell'elenco.",
    )
    expect(templateProblem(text("<p>ok</p>", "{x} e {y}"), reminder)).toContain(
      "WhatsApp: «{x}», «{y}» non sono variabili",
    )
  })

  it("una variabile di un altro testo non vale", () => {
    expect(templateProblem(text("{stage_titolo}"), reminder)).toContain("{stage_titolo}")
    expect(templateProblem(text("{stage_titolo}"), ref("stage-invite"))).toBeNull()
  })

  it.each(["{ importo }", "{importo", "importo}", "{nome-allieva}", "{}", "{{importo}}"])(
    "rifiuta le graffe scritte male: %s",
    (wrong) => expect(templateProblem(text(`Ciao ${wrong} a tutti`), reminder)).not.toBeNull(),
  )

  it("le regole di stile non sono variabili", () => {
    expect(templateProblem(text("<style>p{color:red}</style><p>{importo}</p>"), reminder)).toBeNull()
  })

  it("l'invito senza link non si salva", () => {
    const access = ref("accesso-portale", "BENVENUTO")
    expect(templateProblem(text("<p>Ciao</p>"), access)).toContain("manca {link_accesso}")
    expect(templateProblem(text("{link_accesso}"), access)).toBeNull()
  })
})

describe("anteprima", () => {
  it.each(["{nome_sbagliato}", "{importo", "importo}", "{{importo}}", "{ importo }"])(
    "mai graffe a schermo: %s",
    (wrong) => {
      const out = substituteVariables(
        markUnknownPlaceholders(`Ciao ${wrong} {genitore_nome}`, reminder),
        exampleVars(reminder),
      )
      expect(out).not.toMatch(/[{}]/)
      expect(out).toContain("Maria Rossi")
    },
  )

  it("un sollecito nuovo ha le variabili dei solleciti", () => {
    expect(templateVariables(ref("sollecito-gentile", "SOLLECITO"))).toEqual(
      templateVariables(reminder),
    )
  })
})
