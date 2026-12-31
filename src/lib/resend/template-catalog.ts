import type { EmailCategory } from "@prisma/client"

import type { TemplateVars } from "./template-vars"
import {
  ACCESS_TEMPLATE_SLUG,
  CERT_EXPIRED_TEMPLATE_SLUG,
  CERT_MISSING_TEMPLATE_SLUG,
  CERT_REMINDER_TEMPLATE_SLUG,
  PASSWORD_RESET_TEMPLATE_SLUG,
  RECEIPT_EMAIL_TEMPLATE_SLUG,
  REMINDER_TEMPLATE_CATEGORIES,
  STAGE_INVITE_TEMPLATE_SLUG,
} from "./template-usage"

// ─────────────────────────────────────────────────────────────────────────
// Quali variabili ha ogni testo.
//
// Ogni invio compila le sue: {importo} in un invito a uno stage non lo
// compila nessuno, e la famiglia leggeva il codice fra parentesi. L'elenco
// accanto al testo, l'anteprima, il controllo al salvataggio e quello prima
// dell'invio leggono tutti da qui: una variabile nuova in un invio va
// aggiunta anche in questo file.
// ─────────────────────────────────────────────────────────────────────────

// Spiegazione e valore di esempio per l'anteprima, scritto come lo vedrà chi
// riceve (importi con il simbolo, date per esteso)
const VARIABLES = {
  genitore_nome: ["Nome e cognome di chi riceve", "Maria Rossi"],
  allieva_nome: ["Nome e cognome dell'allieva", "Elena Rossi"],
  importo: ["Importo, con il simbolo", "50,00 €"],
  data_scadenza: ["Giorno della scadenza", "15/10/2026"],
  mese: ["Mese del contributo", "ottobre 2026"],
  tipo_quota: ["Causale: contributo mensile, stage…", "Contributo mensile"],
  corso_nome: ["Nome del corso", "Propedeutica"],
  elenco_rate: [
    "Le rate, divise per allieva. Se manca, con più rate va in fondo",
    "Elena Rossi • ottobre 2026: 50,00 €",
  ],
  tipo_certificato: ["Tipo di certificato", "Non agonistico"],
  giorni_scadenza: ["Quanti giorni mancano, solo il numero", "12"],
  giorni_scaduto: ["Da quanto è scaduto", "19 giorni"],
  stage_titolo: ["Titolo dello stage", "Stage di danza classica"],
  stage_data: ["Giorno dello stage", "23/01/2027"],
  stage_orario_inizio: ["Ora di inizio", "15:00"],
  stage_luogo: ["Dove si tiene", "Sala grande"],
  stage_quota: ["Contributo di partecipazione", "35,00 €"],
  stage_scadenza: ["Ultimo giorno per iscriversi", "16/01/2027"],
  stage_link: [
    "Pagina degli stage nell'area genitori",
    "https://area.irpiniaartedanza.it/parent/stages",
  ],
  numero_ricevuta: ["Numero della ricevuta", "IAD/2026-27/301"],
  data_ricevuta: ["Data della ricevuta", "03/10/2026"],
  data_pagamento: ["Giorno del pagamento", "03/10/2026"],
  metodo: ["Contanti, bonifico, POS…", "Bonifico"],
  destinatario_nome: ["Nome e cognome di chi riceve", "Maria Rossi"],
  area_nome: ["Area genitori, area insegnanti…", "area genitori"],
  descrizione_area: [
    "Cosa si può fare nell'area",
    "consultare contributi, ricevute, presenze e orari delle tue figlie",
  ],
  link_accesso: [
    "Link personale: senza, il testo non si può usare",
    "https://area.irpiniaartedanza.it/auth/confirm?esempio",
  ],
  link_recupero: [
    "Pagina «Password dimenticata»",
    "https://area.irpiniaartedanza.it/password-dimenticata",
  ],
  link_privacy: [
    "Informativa privacy (c'è comunque, in fondo)",
    "https://area.irpiniaartedanza.it/privacy",
  ],
  link_portale: [
    "Indirizzo del portale (c'è comunque, in fondo)",
    "https://area.irpiniaartedanza.it",
  ],
  asd_nome: ["Nome dell'associazione", "A.S.D. IAD Irpinia Arte Danza"],
  asd_email: ["Email della segreteria", "info@irpiniaartedanza.it"],
} as const satisfies Record<string, readonly [description: string, example: string]>

export type TemplateVariable = keyof typeof VARIABLES

const REMINDER_VARS: TemplateVariable[] = [
  "genitore_nome",
  "allieva_nome",
  "mese",
  "importo",
  "data_scadenza",
  "elenco_rate",
  "corso_nome",
  "tipo_quota",
]

const VARS_BY_SLUG: Record<string, TemplateVariable[]> = {
  [CERT_REMINDER_TEMPLATE_SLUG]: [
    "genitore_nome",
    "allieva_nome",
    "tipo_certificato",
    "data_scadenza",
    "giorni_scadenza",
  ],
  [CERT_EXPIRED_TEMPLATE_SLUG]: [
    "genitore_nome",
    "allieva_nome",
    "tipo_certificato",
    "data_scadenza",
    "giorni_scaduto",
  ],
  [CERT_MISSING_TEMPLATE_SLUG]: ["genitore_nome", "allieva_nome"],
  [STAGE_INVITE_TEMPLATE_SLUG]: [
    "genitore_nome",
    "allieva_nome",
    "stage_titolo",
    "stage_data",
    "stage_orario_inizio",
    "stage_luogo",
    "stage_quota",
    "stage_scadenza",
    "stage_link",
  ],
  [RECEIPT_EMAIL_TEMPLATE_SLUG]: [
    "genitore_nome",
    "allieva_nome",
    "numero_ricevuta",
    "data_ricevuta",
    "importo",
  ],
  [ACCESS_TEMPLATE_SLUG]: [
    "destinatario_nome",
    "area_nome",
    "descrizione_area",
    "link_accesso",
    "link_recupero",
    "link_portale",
    "link_privacy",
    "asd_nome",
    "asd_email",
  ],
  [PASSWORD_RESET_TEMPLATE_SLUG]: [
    "destinatario_nome",
    "link_accesso",
    "link_recupero",
    "asd_nome",
    "asd_email",
  ],
  // Non li manda ancora nessuno: le variabili sono quelle del loro testo
  "benvenuto-iscrizione": ["genitore_nome", "allieva_nome", "corso_nome"],
  "conferma-pagamento": [
    "genitore_nome",
    "allieva_nome",
    "importo",
    "tipo_quota",
    "data_pagamento",
    "metodo",
  ],
}

type TemplateRef = { slug: string; category: EmailCategory }

export function templateVariables(
  template: TemplateRef,
): { key: TemplateVariable; description: string }[] {
  const keys =
    VARS_BY_SLUG[template.slug] ??
    // I solleciti si scelgono per categoria: vale anche per uno nuovo
    (REMINDER_TEMPLATE_CATEGORIES.includes(template.category)
      ? REMINDER_VARS
      : (["genitore_nome", "allieva_nome"] satisfies TemplateVariable[]))
  return keys.map((key) => ({ key, description: VARIABLES[key][0] }))
}

export function exampleVars(template: TemplateRef): TemplateVars {
  return Object.fromEntries(
    templateVariables(template).map(({ key }) => [key, VARIABLES[key][1]]),
  )
}

// Senza il link l'invito e il recupero non servono a niente: chi li manda
// scarterebbe il testo salvato, senza dirlo
const REQUIRED_VARS: Record<string, TemplateVariable[]> = {
  [ACCESS_TEMPLATE_SLUG]: ["link_accesso"],
  [PASSWORD_RESET_TEMPLATE_SLUG]: ["link_accesso"],
}

// Ogni coppia di graffe, anche scritta male: «{ importo }», «{nome-allieva}»
const BRACES = /\{([^{}]*)\}/g
// Le regole di stile usano le graffe e non sono variabili
const withoutStyle = (text: string) => text.replace(/<style[\s\S]*?<\/style>/gi, "")

// Quello che resterebbe scritto con le graffe nel messaggio
export function unknownPlaceholders(text: string, template: TemplateRef): string[] {
  const known = new Set<string>(templateVariables(template).map((v) => v.key))
  const wrong: string[] = []
  const rest = withoutStyle(text).replace(BRACES, (match, name: string) => {
    if (!known.has(name)) wrong.push(match)
    return ""
  })
  // Una graffa rimasta sola: «{importo» o «importo}»
  const alone = rest.match(/.{0,12}[{}].{0,16}/)
  if (alone) wrong.push(alone[0].trim())
  return [...new Set(wrong)]
}

export type TemplateText = {
  subject: string
  bodyHtml: string
  bodyText?: string | null
}

export const TEMPLATE_PARTS = {
  subject: "Oggetto",
  bodyHtml: "Email",
  bodyText: "WhatsApp",
} as const

// Perché questo testo non si può salvare, o null
export function templateProblem(
  text: TemplateText,
  template: TemplateRef,
): string | null {
  for (const part of ["subject", "bodyHtml", "bodyText"] as const) {
    const wrong = unknownPlaceholders(text[part] ?? "", template)
    if (wrong.length === 0) continue
    const list = wrong.map((w) => `«${w}»`).join(", ")
    return wrong.length === 1
      ? `${TEMPLATE_PARTS[part]}: ${list} non è una variabile di questo testo. Usa quelle dell'elenco.`
      : `${TEMPLATE_PARTS[part]}: ${list} non sono variabili di questo testo. Usa quelle dell'elenco.`
  }
  for (const required of REQUIRED_VARS[template.slug] ?? []) {
    for (const part of ["bodyHtml", "bodyText"] as const) {
      const value = text[part]?.trim()
      if (value && !value.includes(`{${required}}`)) {
        return `${TEMPLATE_PARTS[part]}: manca {${required}}, senza cui chi riceve non può entrare.`
      }
    }
  }
  return null
}

// Per l'anteprima mentre si scrive: una variabile sbagliata si vede come tale,
// non come la leggerebbe la famiglia
export function markUnknownPlaceholders(text: string, template: TemplateRef): string {
  const known = new Set<string>(templateVariables(template).map((v) => v.key))
  const styles: string[] = []
  return text
    .replace(/<style[\s\S]*?<\/style>/gi, (style) => `\u0000${styles.push(style) - 1}\u0000`)
    .replace(BRACES, (match, name: string) =>
      known.has(name) ? match : `[${name.trim() || "variabile vuota"}: non esiste]`,
    )
    .replace(/\{(?!\w+\})|(?<!\{\w+)\}/g, "")
    .replace(/\u0000(\d+)\u0000/g, (_match, index: string) => styles[Number(index)])
}
