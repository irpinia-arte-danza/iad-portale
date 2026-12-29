import type { FeeType, ScheduleStatus } from "@prisma/client"

// ─────────────────────────────────────────────────────────────────────────
// Mesi già pagati su un altro corso, quando si iscrive a un corso nuovo.
//
// Al cambio di corso il mese pagato resta sul corso vecchio e l'iscrizione
// nuova ne genera un altro: lo stesso mese risulta pagato e in ritardo.
// Il dialog lo segnala e propone la rata nuova come non dovuta:
// - pagato su un corso da cui è ritirata: è un cambio, proposta già attiva
// - pagato su un corso che frequenta ancora: può essere un secondo corso,
//   dovuto per intero. Si segnala soltanto, decide chi iscrive
// Se ci sono mesi del primo tipo contano solo quelli.
// Funzioni pure, usate dal dialog e dalla action con la stessa regola.
// ─────────────────────────────────────────────────────────────────────────

export type PaidMonth = {
  // "2026-11"
  month: string
  courseName: string
  amountCents: number
  withdrawn: boolean
}

type EnrollmentWithSchedules = {
  withdrawalDate: Date | null
  course: { name: string }
  paymentSchedules: {
    feeType: FeeType
    status: ScheduleStatus
    dueDate: Date
    amountCents: number
  }[]
}

// Colonne @db.Date: giorno UTC
export function monthOfDueDate(dueDate: Date): string {
  return new Date(dueDate).toISOString().slice(0, 7)
}

// Le iscrizioni devono essere già quelle dell'anno corrente
export function paidMonths(enrollments: EnrollmentWithSchedules[]): PaidMonth[] {
  return enrollments.flatMap((e) =>
    e.paymentSchedules
      .filter((s) => s.feeType === "MONTHLY" && s.status === "PAID")
      .map((s) => ({
        month: monthOfDueDate(s.dueDate),
        courseName: e.course.name,
        amountCents: s.amountCents,
        withdrawn: e.withdrawalDate !== null,
      })),
  )
}

// I mesi pagati che la nuova iscrizione genererebbe di nuovo: uno per mese,
// in ordine
export function alreadyPaidMonths(params: {
  paid: PaidMonth[]
  firstDueDate: Date
  lastDueDate: Date
}): PaidMonth[] {
  const first = monthOfDueDate(params.firstDueDate)
  const last = monthOfDueDate(params.lastDueDate)
  const inRange = params.paid.filter((p) => p.month >= first && p.month <= last)
  const withdrawn = inRange.filter((p) => p.withdrawn)
  const relevant = withdrawn.length > 0 ? withdrawn : inRange

  const byMonth = new Map<string, PaidMonth>()
  for (const p of relevant) if (!byMonth.has(p.month)) byMonth.set(p.month, p)
  return [...byMonth.values()].sort((a, b) => a.month.localeCompare(b.month))
}

export function alreadyPaidWaiverReason(paid: PaidMonth): string {
  return `già pagata su ${paid.courseName}`
}
