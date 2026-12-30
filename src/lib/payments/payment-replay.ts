import { FeeType, type PaymentMethod } from "@prisma/client"

import type { PaymentCreateValues } from "@/lib/schemas/payment"
import { toDateOnly } from "@/lib/utils/date-only"
import { emptyToNull } from "@/lib/utils/empty-to-null"

import { eurToCents } from "./collection-plan"

// ─────────────────────────────────────────────────────────────────────────
// Stessa chiave di idempotenza: è lo stesso incasso inviato di nuovo, o il
// modulo è stato cambiato fra un tentativo e l'altro?
//
// Si confronta la richiesta con la riga salvata, tenendo conto di quello che
// il server aggiunge da solo: il contributo di iscrizione agganciato senza
// spunta e le scadenze non dovute escluse dall'incasso. Nel dubbio la
// risposta è «diverso»: chi incassa riceve un avviso, mai un falso successo.
// ─────────────────────────────────────────────────────────────────────────

export type SavedPayment = {
  athleteId: string
  parentId: string | null
  feeType: FeeType
  method: PaymentMethod
  amountCents: number
  paymentDate: Date
  notes: string | null
  // Dopo l'incasso ogni scadenza vale quanto incassato
  paymentSchedules: { id: string; amountCents: number }[]
}

export function isSamePayment(
  saved: SavedPayment,
  values: PaymentCreateValues,
  // Fra le scadenze richieste, quelle che oggi risultano non dovute
  waivedIds: ReadonlySet<string>,
): boolean {
  if (
    saved.athleteId !== values.athleteId ||
    saved.parentId !== emptyToNull(values.parentId) ||
    saved.method !== values.method ||
    saved.notes !== emptyToNull(values.notes) ||
    saved.paymentDate.getTime() !== toDateOnly(values.paymentDate).getTime()
  ) {
    return false
  }

  const totalCents = eurToCents(values.amountEur)
  const requested = new Set(values.paymentScheduleIds)
  if (requested.size === 0) {
    return (
      saved.feeType === values.feeType &&
      saved.amountCents === totalCents &&
      // Senza spunte il server aggancia solo il contributo di iscrizione
      (saved.paymentSchedules.length === 0 ||
        saved.feeType === FeeType.ASSOCIATION)
    )
  }

  const savedIds = new Set(saved.paymentSchedules.map((s) => s.id))
  if (savedIds.size === 0) return false
  if ([...savedIds].some((id) => !requested.has(id))) return false
  const excluded = [...requested].filter((id) => !savedIds.has(id))
  if (excluded.some((id) => !waivedIds.has(id))) return false
  if (excluded.length === 0 && saved.amountCents !== totalCents) return false

  // Con una scadenza sola l'importo è quello del pagamento, già confrontato
  if (requested.size === 1) return true
  return saved.paymentSchedules.every((s) => {
    const eur = values.scheduleAmountsEur?.[s.id]
    return eur === undefined || eurToCents(eur) === s.amountCents
  })
}
