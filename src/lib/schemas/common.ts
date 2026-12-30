import { z } from "zod"

// UUIDs
export const uuidSchema = z.string().uuid({
  message: "Identificativo non valido",
})

// Chiave di idempotenza dei moduli che registrano denaro (§17.58). La genera
// il modulo: se manca o è rotta la pagina è vecchia
export const idempotencyKeySchema = z
  .string({ message: "Ricarica la pagina e riprova" })
  .uuid({ message: "Ricarica la pagina e riprova" })

// Email optional (Parent può non avere email)
export const emailOptionalSchema = z
  .string()
  .email({ message: "Email non valida" })
  .optional()
  .or(z.literal(""))

// Email required
export const emailRequiredSchema = z
  .string()
  .min(1, { message: "Email obbligatoria" })
  .email({ message: "Email non valida" })

// Phone italiano (regex condivisa)
const PHONE_REGEX =
  /^(\+39)?\s?3\d{2}\s?\d{6,7}$|^(\+39)?\s?0\d{1,3}\s?\d{5,10}$/
const PHONE_MESSAGE = "Telefono non valido (es. +39 333 1234567)"

// Phone italiano (optional)
export const phoneSchema = z
  .string()
  .regex(PHONE_REGEX, { message: PHONE_MESSAGE })
  .optional()
  .or(z.literal(""))

// Codice fiscale italiano (opzionale, 16 chars con month letter valida)
// Month letter ∈ {A,B,C,D,E,H,L,M,P,R,S,T} — 12 mesi
export const fiscalCodeSchema = z
  .string()
  .regex(
    /^[A-Z]{6}\d{2}[ABCDEHLMPRST]\d{2}[A-Z]\d{3}[A-Z]$/i,
    { message: "Codice fiscale non valido (16 caratteri, formato IT)" }
  )
  .transform((v) => v.toUpperCase())
  .optional()
  .or(z.literal(""))

// Data di nascita di allieve e genitori. L'anno si scrive a mano: "0016" per
// "2016" passava, e l'età diventava di duemila anni
const MIN_BIRTH_YEAR = 1900
export const birthDateSchema = z
  .date({ message: "Data di nascita obbligatoria" })
  .refine((date) => date.getUTCFullYear() >= MIN_BIRTH_YEAR, {
    message: `Controlla l'anno di nascita: dal ${MIN_BIRTH_YEAR} in poi`,
  })
  .refine((date) => isNotInFuture(date), {
    message: "La data di nascita non può essere nel futuro",
  })

// Stringa non vuota (nome, cognome)
export const nonEmptyStringSchema = (fieldLabel: string) =>
  z.string().min(1, { message: `${fieldLabel} obbligatorio` }).trim()

// Result helper per server actions (UI-side error handling senza throw)
export type ActionResult<T = void> =
  | { ok: true; data?: T }
  | { ok: false; error: string }

// Come ActionResult, per i salvataggi con chiave di idempotenza: se il primo
// tentativo era già arrivato con dati diversi, dice quale riga c'è già
export type KeyedActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; existingId?: string }

// Upper bound per Zod .max() su date da <Input type="date"> — evita il
// border bug in cui il midnight UTC del picker viene rigettato come futuro.
export function endOfToday(): Date {
  const d = new Date()
  d.setHours(23, 59, 59, 999)
  return d
}

// "Non nel futuro" calcolato a ogni validazione, da usare con `.refine()`.
// Con `.max(endOfToday())` il limite resta quello del giorno in cui il modulo
// è stato caricato: un server acceso oltre la mezzanotte rifiuta la data di
// oggi come futura (§17.18).
export function isNotInFuture(date: Date): boolean {
  return date <= endOfToday()
}
