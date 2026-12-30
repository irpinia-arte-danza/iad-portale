import type { FeeType } from "@prisma/client"

import { joinNames } from "@/lib/medical-certificates/request-plan"
import {
  buildPaymentReference,
  type PaymentReferenceItem,
} from "@/lib/payments/payment-reference"
import { daysOverdue } from "@/lib/scadenze/due-label"
import { toDateOnly } from "@/lib/utils/date-only"

// ─────────────────────────────────────────────────────────────────────────
// Quanto deve adesso una famiglia: i ritardi e ciò che scade nei prossimi 30
// giorni, una cifra per data. Le rate dell'anno nascono tutte insieme fino a
// giugno: il loro totale non è una cosa da pagare, e nella causale di un
// bonifico sarebbe falso.
//
// Non «la prossima scadenza»: uno stage l'8 nasconderebbe la rata del 10.
// ─────────────────────────────────────────────────────────────────────────

export const DUE_SOON_DAYS = 30

export type HomeSchedule = {
  id: string
  feeType: FeeType
  dueDate: Date
  amountCents: number
  description: string
  athleteId: string
  athleteName: string
}

const sumCents = (rows: { amountCents: number }[]) =>
  rows.reduce((sum, s) => sum + s.amountCents, 0)

export function summarizeDue<T extends HomeSchedule>(schedules: T[], at: Date) {
  const rows = schedules.map((s) => ({ ...s, days: daysOverdue(s.dueDate, at) }))
  const now = rows
    .filter((s) => s.days >= -DUE_SOON_DAYS)
    .map((s) => ({ ...s, overdue: s.days > 0 }))
  const later = rows.filter((s) => s.days < -DUE_SOON_DAYS)

  const byDate = new Map<number, typeof now>()
  for (const s of now.filter((row) => !row.overdue)) {
    const day = toDateOnly(s.dueDate).getTime()
    byDate.set(day, [...(byDate.get(day) ?? []), s])
  }

  return {
    now,
    later,
    overdueCents: sumCents(now.filter((s) => s.overdue)),
    laterCents: sumCents(later),
    upcoming: [...byDate.entries()]
      .sort(([a], [b]) => a - b)
      .map(([, list]) => ({
        dueDate: list[0].dueDate,
        amountCents: sumCents(list),
        what: describeKinds(list),
      })),
  }
}

// Iscrizione e frequenza stanno in un bonifico solo. Stage, saggio e costumi
// no: ognuno ha la sua causale, così l'importo accanto è quello giusto e in
// segreteria si capisce cosa è stato pagato.
const CONTRIBUTIONS: FeeType[] = ["ASSOCIATION", "MONTHLY", "TRIMESTER"]

const EXTRA_LABELS: Partial<Record<FeeType, string>> = {
  STAGE: "stage",
  SHOWCASE_1: "saggio",
  SHOWCASE_2: "saggio",
  COSTUME: "costumi",
}

// «stage», «contributi e stage». Solo contributi: niente, è il caso normale
function describeKinds(rows: HomeSchedule[]): string | null {
  const kinds = rows.map((s) =>
    CONTRIBUTIONS.includes(s.feeType)
      ? "contributi"
      : (EXTRA_LABELS[s.feeType] ?? "altro"),
  )
  const order = ["contributi", "stage", "saggio", "costumi", "altro"]
  const found = order.filter((k) => kinds.includes(k))
  return found.length === 1 && found[0] === "contributi" ? null : joinNames(found)
}

export type PaymentReference = {
  key: string
  athleteName: string
  reference: string
  amountCents: number
}

// Riceve solo le rate da pagare adesso (summarizeDue().now)
export function paymentReferences(schedules: HomeSchedule[]): PaymentReference[] {
  const groups = new Map<string, HomeSchedule[]>()
  for (const s of schedules) {
    const key = CONTRIBUTIONS.includes(s.feeType) ? s.athleteId : s.id
    groups.set(key, [...(groups.get(key) ?? []), s])
  }
  return [...groups.entries()]
    .map(([key, rows]) => ({
      key,
      athleteName: rows[0].athleteName,
      reference: buildPaymentReference({
        athleteName: rows[0].athleteName,
        items: rows.map(
          (s): PaymentReferenceItem =>
            s.feeType === "MONTHLY"
              ? { kind: "month", month: s.dueDate }
              : { kind: "other", label: s.description },
        ),
      }),
      amountCents: rows.reduce((sum, s) => sum + s.amountCents, 0),
    }))
    .sort((a, b) => a.athleteName.localeCompare(b.athleteName, "it"))
}

// ─────────────────────────────────────────────────────────────────────────
// Due corsi, stesso mese: due righe uguali. Solo allora si aggiunge il nome
// del corso, guardando insieme le rate aperte e quelle già pagate (un corso
// pagato e l'altro no). Vale per la pagina, non per la ricevuta in PDF.
// ─────────────────────────────────────────────────────────────────────────

export type CourseLine = {
  feeType: FeeType
  dueDate: Date
  description: string
  courseName: string | null
}

const monthKey = (athleteId: string, line: CourseLine) =>
  `${athleteId}:${line.dueDate.getUTCFullYear()}-${line.dueDate.getUTCMonth()}`

export function courseLabeler(lines: (CourseLine & { athleteId: string })[]) {
  const courses = new Map<string, Set<string>>()
  for (const line of lines) {
    if (line.feeType !== "MONTHLY" || !line.courseName) continue
    const key = monthKey(line.athleteId, line)
    courses.set(key, (courses.get(key) ?? new Set()).add(line.courseName))
  }
  return (athleteId: string, line: CourseLine): string => {
    const ambiguous =
      line.feeType === "MONTHLY" &&
      (courses.get(monthKey(athleteId, line))?.size ?? 0) > 1
    return ambiguous && line.courseName
      ? `${line.description} · ${line.courseName}`
      : line.description
  }
}
