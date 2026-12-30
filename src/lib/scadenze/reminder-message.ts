import {
  escapeHtml,
  substituteVariables,
  substituteVariablesHtml,
} from "@/lib/resend/template-vars"
import { formatDateShort, formatEuro } from "@/lib/utils/format"

import { formatList } from "./reminder-plan"
import { reminderWhatsappText } from "./reminder-text"

// ─────────────────────────────────────────────────────────────────────────
// Il messaggio del sollecito: uno per famiglia, con tutte le rate scelte.
//
// Lo compone il pannello (anteprima e testo per WhatsApp) e lo ricompone
// l'invio dell'email con le rate rilette dal database: la funzione è una
// sola, quindi quello che si vede è quello che parte.
//
// I modelli salvati sono scritti per una rata («il contributo di {mese}
// risulta ancora da saldare»). Con più rate le frasi di partenza passano al
// plurale qui, senza toccare il testo salvato; una frase riscritta da chi usa
// il portale resta com'è.
// ─────────────────────────────────────────────────────────────────────────

export type ReminderRate = {
  scheduleId: string
  athleteId: string
  athleteName: string
  // "novembre 2026" · "iscrizione 2026/2027"
  periodo: string
  amountCents: number
  dueDate: Date
  courseName: string
  feeTypeLabel: string
}

export type ReminderTemplateText = {
  subject: string
  bodyHtml: string
  bodyText: string | null
}

export type ReminderMessage = {
  subject: string
  bodyHtml: string
  bodyText: string | null
  whatsappText: string
  totalCents: number
  athleteNames: string
}

export function ratesByAthlete<T extends ReminderRate>(
  rates: T[],
): { athleteId: string; athleteName: string; rates: T[] }[] {
  const groups = new Map<
    string,
    { athleteId: string; athleteName: string; rates: T[] }
  >()
  for (const rate of rates) {
    const group = groups.get(rate.athleteId)
    if (group) group.rates.push(rate)
    else {
      groups.set(rate.athleteId, {
        athleteId: rate.athleteId,
        athleteName: rate.athleteName,
        rates: [rate],
      })
    }
  }
  return [...groups.values()]
}

// Il corso si nomina solo se serve: chi ne fa due ha due rate dello stesso mese
export function rateLabel(rate: ReminderRate, siblings: ReminderRate[]): string {
  const ambiguous = siblings.some(
    (r) => r.scheduleId !== rate.scheduleId && r.periodo === rate.periodo,
  )
  return ambiguous && rate.courseName
    ? `${rate.periodo}, ${rate.courseName}`
    : rate.periodo
}

function listLines(rates: ReminderRate[]): string[] {
  return ratesByAthlete(rates).flatMap((group) => [
    group.athleteName,
    ...group.rates.map(
      (r) => `• ${rateLabel(r, group.rates)}: ${formatEuro(r.amountCents)}`,
    ),
  ])
}

const TAGS = "((?:\\s|<[^>]+>)*)"

// Le frasi dei testi di partenza, al plurale. Lavora sul modello, prima di
// mettere i valori.
export function pluralizeTemplate(text: string): string {
  return text
    .replace(new RegExp(`\\b([Ii])l contributo di${TAGS}\\{mese\\}`, "g"), "$1 contributi di:$2{mese}")
    .replace(new RegExp(`\\bcontributo di${TAGS}\\{mese\\}`, "g"), "contributi di$1{mese}")
    .replace(new RegExp(`\\{allieva_nome\\}${TAGS}risulta(?=\\s)`, "g"), "{allieva_nome}$1risultano")
    .replace(new RegExp(`\\{allieva_nome\\}${TAGS}è da saldare`, "g"), "{allieva_nome}$1sono da saldare")
    .replace(new RegExp(`\\{allieva_nome\\}${TAGS}scade il(?=\\s)`, "g"), "{allieva_nome}$1scadono a partire dal")
    .replace(/\bImporto((?:<[^>]+>)*:(?:\s|<[^>]+>)*\{importo\})/g, "Totale$1")
    .replace(/\bScadenza((?:<[^>]+>)*:(?:\s|<[^>]+>)*\{data_scadenza\})/g, "Prima scadenza$1")
}

const LIST_VAR = "{elenco_rate}"

export function composeReminder(
  template: ReminderTemplateText,
  recipientName: string,
  rates: ReminderRate[],
): ReminderMessage {
  const several = rates.length > 1
  const totalCents = rates.reduce((sum, r) => sum + r.amountCents, 0)
  // La più vecchia: è quella che rende urgente il messaggio
  const earliest = rates.reduce((min, r) =>
    r.dueDate.getTime() < min.dueDate.getTime() ? r : min,
  )
  const unique = (values: string[]) => [...new Set(values.filter(Boolean))]
  const athleteNames = formatList(ratesByAthlete(rates).map((g) => g.athleteName))
  const lines = listLines(rates)

  const vars = {
    genitore_nome: recipientName,
    allieva_nome: athleteNames,
    importo: formatEuro(totalCents),
    data_scadenza: formatDateShort(earliest.dueDate),
    mese: formatList(unique(rates.map((r) => r.periodo))),
    corso_nome: formatList(unique(rates.map((r) => r.courseName))),
    tipo_quota: formatList(unique(rates.map((r) => r.feeTypeLabel))),
  }

  const prepare = (text: string) => (several ? pluralizeTemplate(text) : text)
  // Senza {elenco_rate} nel modello, con più rate l'elenco va in fondo. Il
  // totale si aggiunge solo se il modello non lo dice già
  const appended = (text: string): string[] | null =>
    several && !text.includes(LIST_VAR)
      ? [
          ...lines,
          ...(text.includes("{importo}")
            ? []
            : [`Totale: ${formatEuro(totalCents)}`]),
        ]
      : null

  function renderHtml(text: string): string {
    // I valori passano per l'escape; l'elenco ha i suoi <br>, quindi entra dopo
    let html = substituteVariablesHtml(prepare(text), vars)
    html = html.split(LIST_VAR).join(lines.map(escapeHtml).join("<br>"))
    const extra = appended(text)
    if (!extra) return html
    const block = `<p>${extra.map(escapeHtml).join("<br>")}</p>\n`
    // Prima della riga che separa la firma, se c'è
    const footer = html.lastIndexOf("<hr")
    return footer >= 0
      ? html.slice(0, footer) + block + html.slice(footer)
      : `${html}\n${block}`
  }

  function renderText(text: string): string {
    const plain = substituteVariables(prepare(text), {
      ...vars,
      elenco_rate: lines.join("\n"),
    })
    const extra = appended(text)
    return extra ? `${plain.trimEnd()}\n\n${extra.join("\n")}` : plain
  }

  const bodyHtml = renderHtml(template.bodyHtml)
  const bodyText = template.bodyText?.trim() ? renderText(template.bodyText) : null

  return {
    // L'oggetto sta su una riga
    subject: substituteVariables(prepare(template.subject), {
      ...vars,
      elenco_rate: lines.join(" "),
    }),
    bodyHtml,
    bodyText,
    whatsappText: reminderWhatsappText({ bodyText, bodyHtml }),
    totalCents,
    athleteNames,
  }
}
