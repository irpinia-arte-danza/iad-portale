import type { FeeType, ScheduleStatus } from "@prisma/client"

import { daysOverdue } from "./due-label"

// ─────────────────────────────────────────────────────────────────────────
// Una rata si sollecita solo se è ancora da pagare ed è scaduta.
//
// Chi ha tempo fino al 10 non è in ritardo il 3: chiedere soldi non ancora
// dovuti è un errore verso la famiglia, non un promemoria.
//
// La pagina può essere aperta da un pezzo, e nel frattempo la rata può essere
// stata incassata da un altro dispositivo: prima di sollecitare lo stato si
// rilegge dal database e passa da qui.
// ─────────────────────────────────────────────────────────────────────────

export type ReminderBlock = "PAID" | "WAIVED" | "NOT_OVERDUE"

const BLOCK_MESSAGE: Record<ReminderBlock, string> = {
  PAID: "Rata già incassata: non serve più sollecitarla.",
  WAIVED: "Rata segnata come non dovuta: non serve più sollecitarla.",
  NOT_OVERDUE: "Rata non ancora scaduta: si sollecita solo chi è in ritardo.",
}

export function reminderBlock(
  schedule: { status: ScheduleStatus; dueDate: Date },
  at: Date = new Date(),
): ReminderBlock | null {
  if (schedule.status === "PAID") return "PAID"
  if (schedule.status !== "DUE" && schedule.status !== "OVERDUE") {
    return "WAIVED"
  }
  return daysOverdue(schedule.dueDate, at) > 0 ? null : "NOT_OVERDUE"
}

// Perché la rata non si sollecita; null se si può
export function reminderBlocker(
  schedule: { status: ScheduleStatus; dueDate: Date },
  at: Date = new Date(),
): string | null {
  const block = reminderBlock(schedule, at)
  return block ? BLOCK_MESSAGE[block] : null
}

// Stage, saggio e costumi: l'invio dei solleciti non li conosce ancora, e il
// tasto rispondeva «Scadenza non trovata»
const NOT_REMINDABLE: FeeType[] = [
  "STAGE",
  "SHOWCASE_1",
  "SHOWCASE_2",
  "COSTUME",
]

/** Se mostrare «Sollecita» su una rata aperta: vale ovunque ci sia il tasto */
export function canRemind(
  schedule: { feeType: FeeType; dueDate: Date },
  at: Date = new Date(),
): boolean {
  return (
    !NOT_REMINDABLE.includes(schedule.feeType) &&
    daysOverdue(schedule.dueDate, at) > 0
  )
}
