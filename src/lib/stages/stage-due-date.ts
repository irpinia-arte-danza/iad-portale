// Scadenza della rata di uno stage: sette giorni prima, o la chiusura delle
// iscrizioni se viene prima; mai nel passato rispetto a `today`.
// Tutto in giorni UTC, come le colonne @db.Date.

export function startOfUTCDate(d: Date): Date {
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
  )
}

export function computeScheduleDueDate(
  stageDate: Date,
  registrationDeadline: Date | null | undefined,
  today: Date = startOfUTCDate(new Date()),
): Date {
  const candidate = startOfUTCDate(stageDate)
  candidate.setUTCDate(candidate.getUTCDate() - 7)

  const deadline = registrationDeadline ? startOfUTCDate(registrationDeadline) : null
  const due = deadline && deadline < candidate ? deadline : candidate
  return due < today ? today : due
}
