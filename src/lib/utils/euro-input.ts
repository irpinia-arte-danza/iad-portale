// ─────────────────────────────────────────────────────────────────────────
// Gli importi scritti a mano: "12,50" e "12.50" sono la stessa cifra.
//
// Il punto seguito da tre cifre separa le migliaia ("1.250" = 1250), come si
// scrive in Italia. Quello che non è un importo dà null e il campo non lo
// accetta: meglio un tasto che non scrive di una cifra letta male.
// ─────────────────────────────────────────────────────────────────────────

const PLAIN = /^\d*(?:[.,]\d{0,2})?$/
const WITH_THOUSANDS = /^\d{1,3}(?:\.\d{3})+(?:,\d{0,2})?$/

// Toglie il simbolo e gli spazi di un importo incollato ("€ 1.250,00")
export function cleanEuroText(text: string): string {
  return text.replace(/[€\s]/g, "")
}

// Euro; undefined = campo vuoto; null = non è un importo
export function parseEuroText(text: string): number | undefined | null {
  const clean = cleanEuroText(text)
  if (clean === "" || clean === "," || clean === ".") return undefined
  if (WITH_THOUSANDS.test(clean)) {
    return Number(clean.replaceAll(".", "").replace(",", "."))
  }
  if (PLAIN.test(clean)) return Number(clean.replace(",", "."))
  return null
}

// Due decimali sempre, senza punto delle migliaia: è un campo da correggere
export function formatEuroText(eur: number | null | undefined): string {
  if (eur === null || eur === undefined || !Number.isFinite(eur)) return ""
  return eur.toFixed(2).replace(".", ",")
}
