// Quante email restano, in parole. Senza database: serve anche al browser.

export type EmailQuota = {
  dailyLimit: number
  sentToday: number
  remainingToday: number
  remainingMonth: number
}

export function remainingLabel(quota: EmailQuota): string {
  const left = Math.min(quota.remainingToday, quota.remainingMonth)
  return left === 1
    ? "Oggi se ne può mandare ancora 1."
    : `Oggi se ne possono mandare ancora ${left}.`
}

// null se l'invio ci sta. `selectable`: chi invia può sceglierne meno
export function quotaMessage(
  count: number,
  quota: EmailQuota,
  selectable = true,
): string | null {
  const { remainingToday, remainingMonth, dailyLimit } = quota
  if (count <= remainingToday && count <= remainingMonth) return null

  const monthly = remainingMonth < remainingToday
  const left = monthly ? remainingMonth : remainingToday
  const period = monthly ? "Questo mese" : "Oggi"
  const retry = monthly ? "il mese prossimo" : "domani"

  if (left === 0) {
    return `${period} non si possono mandare altre email: il limite è raggiunto. Non è partito niente, riprova ${retry}.`
  }
  const have = left === 1 ? "resta 1 email" : `restano ${left} email`
  const advice =
    !monthly && count > dailyLimit
      ? `In un giorno se ne possono mandare al massimo ${dailyLimit}: dividi l'invio.`
      : selectable
        ? `Scegline meno o riprova ${retry}.`
        : `Riprova ${retry}.`
  return `${period} ${have} da mandare e qui ne servono ${count}: non è partito niente. ${advice}`
}

