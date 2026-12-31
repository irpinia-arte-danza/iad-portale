import { nextAcademicYearLabel } from "@/lib/school-calendar"
import { dateOnly } from "@/lib/utils/date-only"

// Le regole degli anni accademici che servono alla pagina. Funzioni pure;
// `today` è un giorno di calendario di Roma a mezzanotte UTC.

type YearRow = {
  label: string
  startDate: Date
  isCurrent: boolean
  associationFeeCents: number
  monthlyRenewalDay: number
}

export type AcademicYearSuggestion = {
  label: string
  startDate: Date
  endDate: Date
  associationFeeEur: number
  monthlyRenewalDay: number
}

// L'anno da proporre in «Nuovo anno»: il primo che manca dopo quello
// corrente, dal 1° settembre al 30 giugno, con lo stesso contributo.
export function suggestAcademicYear(
  years: YearRow[],
  today: Date,
): AcademicYearSuggestion {
  const reference =
    years.find((y) => y.isCurrent) ??
    [...years].sort((a, b) => b.startDate.getTime() - a.startDate.getTime())[0] ??
    null

  const calendarYear = today.getUTCFullYear()
  let label =
    (reference && nextAcademicYearLabel(reference.label)) ??
    `${calendarYear}-${calendarYear + 1}`
  const taken = new Set(years.map((y) => y.label))
  while (taken.has(label)) label = nextAcademicYearLabel(label) as string

  const [start, end] = label.split("-").map(Number)
  return {
    label,
    startDate: dateOnly(start, 8, 1),
    endDate: dateOnly(end, 5, 30),
    associationFeeEur: (reference?.associationFeeCents ?? 0) / 100,
    monthlyRenewalDay: reference?.monthlyRenewalDay ?? 10,
  }
}

export type AcademicYearState = "current" | "future" | "past"

// Un anno non ancora iniziato non è «Storico»
export function academicYearState(
  year: { startDate: Date; isCurrent: boolean },
  today: Date,
): AcademicYearState {
  if (year.isCurrent) return "current"
  return year.startDate.getTime() > today.getTime() ? "future" : "past"
}

// Il passaggio automatico va solo in avanti: se è corrente un anno più nuovo
// di quello che copre oggi, l'ha scelto l'admin e il cron non lo tocca.
export function isBackwardRollover(
  current: { startDate: Date } | null,
  target: { startDate: Date },
): boolean {
  return current !== null && current.startDate.getTime() > target.startDate.getTime()
}

// Impostando a mano un anno più vecchio di quello che copre oggi, la notte
// il cron torna avanti: la conferma lo deve dire. null se non succede.
export function yearRestoredTonight<
  T extends { label: string; startDate: Date; endDate: Date },
>(years: T[], chosen: { startDate: Date }, today: Date): T | null {
  const covering = years.filter(
    (y) =>
      y.startDate.getTime() <= today.getTime() && y.endDate.getTime() >= today.getTime(),
  )
  // Con due anni sovrapposti il cron non sceglie
  if (covering.length !== 1) return null
  return covering[0].startDate.getTime() > chosen.startDate.getTime() ? covering[0] : null
}
