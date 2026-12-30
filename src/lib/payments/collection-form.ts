import type { FeeType, PaymentMethod } from "@prisma/client"

import { splitOpenSchedules } from "@/lib/scadenze/due-now"
import { daysOverdue } from "@/lib/scadenze/due-label"

// ─────────────────────────────────────────────────────────────────────────
// Le scelte del modulo di incasso che non dipendono dallo schermo (audit UX
// U4, U5, U26): cosa è già spuntato, quali mesi si vedono, chi paga, cosa
// manca per registrare.
//
// Il caso di partenza: importo scritto, nessun mese spuntato, «Pagamento
// registrato». Il mese restava aperto e la famiglia riceveva un sollecito per
// una cosa già pagata.
// ─────────────────────────────────────────────────────────────────────────

export const FREE_PAYMENT_LABEL =
  "Non è un contributo in elenco (body, lezione privata…)"

type OpenSchedule = {
  id: string
  feeType: FeeType
  dueDate: Date
  amountCents: number
  category: string
}

// I contributi in ritardo, già spuntati. Saggio e costumi hanno ricevute con
// una numerazione loro e non si incassano insieme ai mesi: se sono in ritardo
// tutti e due si parte dai mesi.
export function overdueToCollect<T extends OpenSchedule>(
  schedules: T[],
  at: Date,
): T[] {
  const overdue = schedules.filter((s) => daysOverdue(s.dueDate, at) > 0)
  const first = overdue.find((s) => s.feeType === "MONTHLY") ?? overdue[0]
  return first ? overdue.filter((s) => s.category === first.category) : []
}

// Quelli in vista: i ritardi, la prossima scadenza e il prossimo mese (uno
// stage prima del 10 non deve nasconderlo). Gli altri stanno dietro «Mostra
// gli altri mesi», tranne quelli spuntati.
export function schedulesInView<T extends OpenSchedule>(
  schedules: T[],
  keepIds: readonly string[],
  at: Date,
): T[] {
  const months = schedules.filter((s) => s.feeType === "MONTHLY")
  const inView = new Set([
    ...splitOpenSchedules(schedules, at).now.map((s) => s.id),
    ...splitOpenSchedules(months, at).now.map((s) => s.id),
    ...keepIds,
  ])
  return schedules.filter((s) => inView.has(s.id))
}

// Il genitore segnato come pagante; se è uno solo, lui. Vuoto se sono più
// d'uno e nessuno è segnato: lì si sceglie.
export function defaultPayerId(
  relations: { isPrimaryPayer: boolean; parent: { id: string } }[],
): string {
  const payer =
    relations.find((r) => r.isPrimaryPayer) ??
    (relations.length === 1 ? relations[0] : undefined)
  return payer?.parent.id ?? ""
}

// La nota di un pagamento libero è la descrizione della ricevuta; con delle
// scadenze resta interna. Sul contributo di iscrizione la dicitura è fissa.
export function notesArePrinted(payment: {
  feeType: FeeType
  scheduleCount: number
}): boolean {
  return payment.scheduleCount === 0 && payment.feeType !== "ASSOCIATION"
}

// Pagamento libero con causale Altro: senza descrizione la ricevuta direbbe
// solo «Altro». Vale per l'inserimento e per la modifica.
export function descriptionRequired(payment: {
  feeType: FeeType
  scheduleCount: number
}): boolean {
  return payment.scheduleCount === 0 && payment.feeType === "OTHER"
}

export function missingToCollect(values: {
  athleteId: string
  paymentScheduleIds: string[]
  freePayment?: boolean
  feeType: FeeType
  amountEur: number
  notes?: string
  method?: PaymentMethod
  paymentDate?: Date
}): string[] {
  if (!values.athleteId) return ["l'allieva"]

  const missing: string[] = []
  if (values.paymentScheduleIds.length === 0) {
    if (!values.freePayment) {
      missing.push(`i contributi da incassare, oppure «${FREE_PAYMENT_LABEL}»`)
    } else {
      if (!(values.amountEur > 0)) missing.push("l'importo")
      if (
        descriptionRequired({ feeType: values.feeType, scheduleCount: 0 }) &&
        !values.notes?.trim()
      ) {
        missing.push("la descrizione")
      }
    }
  }
  if (!values.method) missing.push("il metodo di pagamento")
  if (!values.paymentDate) missing.push("la data")
  return missing
}
