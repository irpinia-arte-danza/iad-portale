import { toDateOnly } from "@/lib/utils/date-only"

import { daysOverdue } from "./due-label"

// ─────────────────────────────────────────────────────────────────────────
// Cosa si incassa adesso, nella scheda allieva.
//
// Le rate dell'anno nascono tutte insieme, fino a giugno: sommarle dava «Da
// incassare 540 €» accanto a «Contributi in regola». Adesso contano i ritardi
// e la prossima scadenza; il resto sono i mesi successivi.
//
// «La prossima» è un giorno, non una riga: chi fa due corsi il 10 ne paga due.
// ─────────────────────────────────────────────────────────────────────────

export function splitOpenSchedules<
  T extends { dueDate: Date; amountCents: number },
>(schedules: T[], at: Date) {
  const day = (s: T) => toDateOnly(s.dueDate).getTime()
  const isOverdue = (s: T) => daysOverdue(s.dueDate, at) > 0

  const nextDay = Math.min(...schedules.filter((s) => !isOverdue(s)).map(day))
  const now = schedules.filter((s) => isOverdue(s) || day(s) === nextDay)
  const later = schedules.filter((s) => !isOverdue(s) && day(s) !== nextDay)
  const cents = (list: T[]) => list.reduce((sum, s) => sum + s.amountCents, 0)

  return {
    now,
    later,
    nowCents: cents(now),
    overdueCents: cents(now.filter(isOverdue)),
    laterCents: cents(later),
  }
}
