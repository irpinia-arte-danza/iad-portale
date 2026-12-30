import type { FeeType } from "@prisma/client"

import {
  buildPaymentReference,
  type PaymentReferenceItem,
} from "@/lib/payments/payment-reference"
import { daysOverdue } from "@/lib/scadenze/due-label"
import { splitOpenSchedules } from "@/lib/scadenze/due-now"

// ─────────────────────────────────────────────────────────────────────────
// Quanto deve adesso una famiglia: i ritardi e la prossima scadenza. Le rate
// dell'anno nascono tutte insieme fino a giugno: il loro totale non è una
// cosa da pagare, e nella causale di un bonifico sarebbe falso.
//
// «Adesso» è lo stesso della scheda allieva (splitOpenSchedules): la
// segreteria e la famiglia leggono la stessa cifra. Con più figlie la
// prossima scadenza è una sola, la prima fra tutte.
// ─────────────────────────────────────────────────────────────────────────

export type HomeSchedule = {
  id: string
  feeType: FeeType
  dueDate: Date
  amountCents: number
  description: string
  athleteId: string
  athleteName: string
}

export function summarizeDue<T extends HomeSchedule>(schedules: T[], at: Date) {
  const { now, later, overdueCents, nowCents, laterCents } = splitOpenSchedules(
    schedules,
    at,
  )
  return {
    now: now.map((s) => ({ ...s, overdue: daysOverdue(s.dueDate, at) > 0 })),
    later,
    overdueCents,
    laterCents,
    nextCents: nowCents - overdueCents,
    nextDate: now.find((s) => daysOverdue(s.dueDate, at) <= 0)?.dueDate ?? null,
  }
}

// Iscrizione e frequenza stanno in un bonifico solo. Stage, saggio e costumi
// no: ognuno ha la sua causale, così l'importo accanto è quello giusto e in
// segreteria si capisce cosa è stato pagato.
const CONTRIBUTIONS: FeeType[] = ["ASSOCIATION", "MONTHLY", "TRIMESTER"]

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
