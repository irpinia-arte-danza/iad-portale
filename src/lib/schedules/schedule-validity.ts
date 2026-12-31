import { DAY_OF_WEEK_LABELS } from "@/lib/schemas/course-schedule"

// ─────────────────────────────────────────────────────────────────────────
// Un orario vale da un giorno a un altro (o senza fine).
//
// Quando il corso cambia giorno a metà anno restano due righe: la vecchia
// chiusa al giorno prima e la nuova che comincia quel giorno. Chi legge gli
// orari chiede sempre «quale vale in questo giorno», mai «l'ultimo scritto».
//
// `day` è un giorno di calendario di Roma a mezzanotte UTC (todayDateOnly).
// ─────────────────────────────────────────────────────────────────────────

type Validity = { validFrom: Date; validTo: Date | null }

// Filtri Prisma per CourseSchedule
export function validOn(day: Date) {
  return {
    validFrom: { lte: day },
    OR: [{ validTo: null }, { validTo: { gte: day } }],
  }
}

// Valido oggi o più avanti: per dire anche che cosa cambierà
export function notEndedOn(day: Date) {
  return { OR: [{ validTo: null }, { validTo: { gte: day } }] }
}

export type ScheduleState = "current" | "future" | "ended"

export function scheduleStateOn(schedule: Validity, day: Date): ScheduleState {
  if (schedule.validFrom.getTime() > day.getTime()) return "future"
  if (schedule.validTo && schedule.validTo.getTime() < day.getTime()) return "ended"
  return "current"
}

const DAY_MONTH = new Intl.DateTimeFormat("it-IT", {
  timeZone: "UTC",
  day: "2-digit",
  month: "2-digit",
})

// 8 e 11 cominciano per vocale: «dall'11/01», «fino all'08/02»
function withPreposition(day: Date, plain: string, elided: string): string {
  const text = DAY_MONTH.format(day)
  return /^(08|11)/.test(text) ? `${elided}'${text}` : `${plain} ${text}`
}

export function fromDay(day: Date): string {
  return withPreposition(day, "dal", "dall")
}

export function untilDay(day: Date): string {
  return `fino ${withPreposition(day, "al", "all")}`
}

export function previousDay(day: Date): Date {
  return new Date(day.getTime() - 24 * 60 * 60 * 1000)
}

// La nota accanto a un orario: «dal 12/01» se deve ancora cominciare, «fino
// all'11/01» se ce n'è già un altro che prende il suo posto. Una fine qualsiasi
// (il 30 giugno) non si scrive: vale per tutti e non dice niente.
export function scheduleNote(
  schedule: Validity,
  sameCourse: Validity[],
  day: Date,
): string | null {
  if (scheduleStateOn(schedule, day) === "future") return fromDay(schedule.validFrom)
  const end = schedule.validTo
  if (!end) return null
  return sameCourse.some((s) => s.validFrom.getTime() > end.getTime())
    ? untilDay(end)
    : null
}

export type ScheduleSlot = {
  dayOfWeek: number
  startTime: string
  endTime: string
  location: string | null
}

export function sameSlot(a: ScheduleSlot, b: ScheduleSlot): boolean {
  return (
    a.dayOfWeek === b.dayOfWeek &&
    a.startTime === b.startTime &&
    a.endTime === b.endTime &&
    (a.location ?? "") === (b.location ?? "")
  )
}

function slotLabel(slot: ScheduleSlot, other: ScheduleSlot): string {
  const day = (DAY_OF_WEEK_LABELS[slot.dayOfWeek] ?? "—").toLowerCase()
  // Basta l'inizio, se è quello (o il giorno) che cambia
  const onlyStart =
    slot.dayOfWeek !== other.dayOfWeek || slot.startTime !== other.startTime
  const time = onlyStart ? slot.startTime : `${slot.startTime}–${slot.endTime}`
  const place =
    (slot.location ?? "") !== (other.location ?? "")
      ? ` (${slot.location || "senza luogo"})`
      : ""
  return `${day} ${time}${place}`
}

// «Fino all'11/01 resta martedì 16:30. Dal 12/01 diventa giovedì 16:30.»
export function describeScheduleChange(
  before: ScheduleSlot,
  after: ScheduleSlot,
  from: Date,
): string {
  const until = untilDay(previousDay(from))
  const since = fromDay(from)
  return (
    `${until[0].toUpperCase()}${until.slice(1)} resta ${slotLabel(before, after)}. ` +
    `${since[0].toUpperCase()}${since.slice(1)} diventa ${slotLabel(after, before)}.`
  )
}
