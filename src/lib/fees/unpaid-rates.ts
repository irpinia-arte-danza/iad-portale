import { z } from "zod"

// ─────────────────────────────────────────────────────────────────────────
// Un importo (o una scadenza) cambia dopo che le rate sono già state create.
//
// Le rate non seguono da sole il nuovo valore, e prima nessuno lo diceva. Il
// salvataggio si ferma, dice quante rate non pagate hanno il valore vecchio e
// chiede cosa farne. Senza una scelta non si tocca niente: chi ha già letto
// un importo nella sua area non deve trovarne un altro per sbaglio.
//
// La domanda la compone il server, che rilegge le rate; il riquadro
// (components/forms/unpaid-rates-dialog.tsx) la mostra e basta.
// ─────────────────────────────────────────────────────────────────────────

export type UnpaidRatesQuestion = {
  title: string
  // Che cosa cambia, una riga per valore: «Caparra: da 40,00 € a 45,00 €»
  details: string[]
  keepText: string
  // null: si può solo lasciarle come sono
  updateText: string | null
  // Con più mesi si sceglie da quale; vuoto se la domanda è sì o no
  months: { key: string; label: string; count: number }[]
  // Il mese già scelto quando si preme «Aggiornale»
  defaultMonth?: string
}

export const unpaidRatesChoiceSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("KEEP") }),
  z.object({
    mode: z.literal("UPDATE"),
    // "2027-02": da questo mese in poi
    from: z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
      .optional(),
  }),
])

export type UnpaidRatesChoice = z.infer<typeof unpaidRatesChoiceSchema>

// Risposta di un salvataggio che si è fermato a chiedere: niente è cambiato
export type UnpaidRatesPending = {
  ok: false
  error: string
  unpaidRates: UnpaidRatesQuestion
}

export function askAboutUnpaidRates(question: UnpaidRatesQuestion): UnpaidRatesPending {
  return { ok: false, error: question.title, unpaidRates: question }
}

export function countRates(count: number): string {
  return count === 1 ? "1 rata non pagata" : `${count} rate non pagate`
}
