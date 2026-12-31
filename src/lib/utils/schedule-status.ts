import type { ScheduleStatus } from "@prisma/client"

import { DUE_SOON_DAYS, daysOverdue } from "@/lib/scadenze/due-label"

export type ScheduleDisplayStatus =
  | "OVERDUE"
  | "DUE"
  | "FUTURE"
  | "PAID"
  | "WAIVED"

// "Oggi" è il giorno di calendario di Roma, non quello del server: calcolato
// con setHours(0,0,0,0) su Vercel (che gira in UTC) fra mezzanotte e le 2 il
// giorno era ancora quello prima, e una rata scaduta ieri finiva fra quelle
// "in scadenza". Stessa correzione già fatta per la dashboard e per l'elenco
// Scadenze (vedi §17.40). La soglia è la sua: DUE_SOON_DAYS.
export function computeScheduleDisplayStatus(
  schedule: {
    status: ScheduleStatus
    dueDate: Date
  },
  at: Date = new Date(),
): ScheduleDisplayStatus {
  if (schedule.status === "PAID") return "PAID"
  if (schedule.status === "WAIVED") return "WAIVED"

  const overdue = daysOverdue(schedule.dueDate, at)
  if (overdue > 0) return "OVERDUE"
  return overdue >= -DUE_SOON_DAYS ? "DUE" : "FUTURE"
}
