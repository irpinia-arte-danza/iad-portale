import { z } from "zod"
import { FeeType, PaymentMethod } from "@prisma/client"

import { idempotencyKeySchema, isNotInFuture, uuidSchema } from "./common"

const FEE_TYPE_VALUES = [
  "ASSOCIATION",
  "MONTHLY",
  "TRIMESTER",
  "STAGE",
  "SHOWCASE_1",
  "SHOWCASE_2",
  "COSTUME",
  "TRIAL_LESSON",
  "OTHER",
] as const satisfies ReadonlyArray<FeeType>

const PAYMENT_METHOD_VALUES = [
  "CASH",
  "TRANSFER",
  "POS",
  "SUMUP_LINK",
  "OTHER",
] as const satisfies ReadonlyArray<PaymentMethod>

// Etichette per la famiglia (ricevuta, PDF, portale genitori) e per il
// gestionale. "Contributo" è il termine corretto per una ASD; i valori
// dell'enum FeeType nel database restano invariati.
export const FEE_TYPE_LABELS: Record<FeeType, string> = {
  ASSOCIATION: "Contributo di iscrizione",
  MONTHLY: "Contributo mensile",
  TRIMESTER: "Contributo trimestrale",
  STAGE: "Stage",
  SHOWCASE_1: "Saggio (1° acconto)",
  SHOWCASE_2: "Saggio (saldo)",
  COSTUME: "Costume",
  TRIAL_LESSON: "Lezione di prova",
  OTHER: "Altro",
}

// ─────────────────────────────────────────────────────────────────────────
// Etichette corte per i chip degli elenchi.
//
// "Contributo di iscrizione + Contributo mensile" è giusto in una ricevuta,
// ma dentro un chip di tabella diventa un muro di testo tagliato a metà. Qui
// la versione breve, con la parola intera sempre leggibile nel `title`.
// ─────────────────────────────────────────────────────────────────────────
export const FEE_TYPE_SHORT_LABELS: Record<FeeType, string> = {
  ASSOCIATION: "Iscrizione",
  MONTHLY: "Mensile",
  TRIMESTER: "Trimestrale",
  STAGE: "Stage",
  SHOWCASE_1: "Saggio acconto",
  SHOWCASE_2: "Saggio saldo",
  COSTUME: "Costume",
  TRIAL_LESSON: "Prova",
  OTHER: "Altro",
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: "Contanti",
  TRANSFER: "Bonifico",
  POS: "POS",
  SUMUP_LINK: "Link SumUp",
  OTHER: "Altro",
}

// I campi del modulo. La chiave non è un campo: la aggiunge chi invia
export const paymentFormSchema = z.object({
  athleteId: uuidSchema,
  parentId: z.string().uuid().optional().or(z.literal("")),
  // Scadenze che il pagamento chiude: anche più d'una, una sola ricevuta.
  // Vuoto = pagamento libero (es. lezione di prova).
  paymentScheduleIds: z
    .array(uuidSchema)
    .max(24, "Troppe scadenze in un solo pagamento"),
  // Con scadenze spuntate lo ricalcola il server dalla prima scadenza
  feeType: z.enum(FEE_TYPE_VALUES, { message: "Causale non valida" }),
  method: z.enum(PAYMENT_METHOD_VALUES, { message: "Metodo non valido" }),
  amountEur: z
    .number({ message: "Importo obbligatorio" })
    .min(0.01, "Importo deve essere positivo")
    .max(10000, "Importo troppo alto"),
  // Importo incassato per scadenza (id → euro), usato con più scadenze.
  // Zero e importi oltre il dovuto li rifiuta planCollection con il motivo.
  scheduleAmountsEur: z
    .record(uuidSchema, z.number().min(0).max(10000, "Importo troppo alto"))
    .optional(),
  paymentDate: z.date().refine(isNotInFuture, {
    message: "La data di pagamento non può essere nel futuro",
  }),
  notes: z.string().trim().max(500).optional(),
})

export const paymentCreateSchema = paymentFormSchema.extend({
  idempotencyKey: idempotencyKeySchema,
})

export const paymentUpdateSchema = z.object({
  notes: z.string().trim().max(500).optional(),
})

export const paymentReverseSchema = z.object({
  reversalReason: z
    .string()
    .trim()
    .min(3, "Motivo storno obbligatorio (min 3 caratteri)")
    .max(500, "Motivo troppo lungo (max 500 caratteri)"),
})

export type PaymentFormValues = z.infer<typeof paymentFormSchema>
export type PaymentCreateValues = z.infer<typeof paymentCreateSchema>
export type PaymentUpdateValues = z.infer<typeof paymentUpdateSchema>
export type PaymentReverseValues = z.infer<typeof paymentReverseSchema>
