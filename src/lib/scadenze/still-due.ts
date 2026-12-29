import type { ScheduleStatus } from "@prisma/client"

// ─────────────────────────────────────────────────────────────────────────
// Una rata si sollecita solo se è ancora da pagare.
//
// La pagina può essere aperta da un pezzo, e nel frattempo la rata può essere
// stata incassata da un altro dispositivo: prima di sollecitare lo stato si
// rilegge dal database e passa da qui.
// ─────────────────────────────────────────────────────────────────────────

// Perché la rata non si sollecita più; null se è ancora da pagare
export function reminderBlocker(status: ScheduleStatus): string | null {
  if (status === "DUE" || status === "OVERDUE") return null
  if (status === "PAID") {
    return "Rata già incassata: non serve più sollecitarla."
  }
  return "Rata segnata come non dovuta: non serve più sollecitarla."
}
