// Testi di stage e saggio usati sia dal browser sia dal server

// ── Cancellazione con dei pagamenti ─────────────────────────────────────

export function paymentsRegistered(count: number): string {
  return count === 1
    ? "C'è 1 pagamento già registrato"
    : `Ci sono ${count} pagamenti già registrati`
}

// Il server ricontrolla: la conferma vale solo per il numero letto
export function deleteNeedsConfirm(
  paid: number,
  confirmed: number | undefined,
): string | null {
  if (paid === 0 || paid === confirmed) return null
  return `${paymentsRegistered(paid)}: rileggi l'avviso e conferma di nuovo. Non è stato cancellato niente.`
}

// ── Rate aggiornate dopo un cambio di importi o date ────────────────────

export function updatedRatesText(count: number | undefined): string | undefined {
  if (!count) return undefined
  return count === 1
    ? "1 rata aggiornata ai valori nuovi."
    : `${count} rate aggiornate ai valori nuovi.`
}
