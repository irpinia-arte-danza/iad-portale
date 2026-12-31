// ─────────────────────────────────────────────────────────────────────────
// Cosa dire a chi ha premuto il tasto quando qualcosa va storto.
//
// Due famiglie di errori. Quelli che sono una risposta per la persona
// («File troppo grande (max 3 MB)», «Il contenuto del file non è un PDF»):
// UserFacingError, il messaggio è scritto per essere letto. Tutti gli altri
// — Storage che non risponde, Prisma, bug — hanno messaggi tecnici che a
// Giuseppina non dicono niente e a un estraneo dicono troppo: il toast
// riceve una frase fissa e il dettaglio va nei log (logError).
// ─────────────────────────────────────────────────────────────────────────

// Solo se due salvataggi arrivano insieme: di solito il doppione si riconosce
// prima (src/lib/people)
export const FISCAL_CODE_TAKEN =
  "C'è già una scheda con questo codice fiscale: cercala, anche nel Cestino"

export const GENERIC_ERROR_MESSAGE = "Operazione non riuscita. Riprova."
// Rete assente o risposta mai arrivata: il salvataggio potrebbe esserci stato
export const CONNECTION_ERROR_MESSAGE =
  "Connessione assente o lenta. Prima di riprovare controlla se è già stato salvato."

const DIGEST_PREFIX = "USER_FACING;"

export class UserFacingError extends Error {
  // In produzione Next toglie il testo degli errori lanciati da una server
  // action e lascia passare solo il digest: il messaggio viaggia lì
  readonly digest: string

  constructor(message: string) {
    super(message)
    this.name = "UserFacingError"
    this.digest = DIGEST_PREFIX + message
  }
}

// Il messaggio scritto per la persona, sul server e nel browser; null per
// tutti gli altri errori
export function userFacingText(error: unknown): string | null {
  if (typeof error !== "object" || error === null || !("digest" in error)) return null
  const { digest } = error
  return typeof digest === "string" && digest.startsWith(DIGEST_PREFIX)
    ? digest.slice(DIGEST_PREFIX.length)
    : null
}

export function userFacingMessage(error: unknown): string {
  return userFacingText(error) ?? GENERIC_ERROR_MESSAGE
}
