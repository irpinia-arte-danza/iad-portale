import { z } from "zod"

import { descriptionRequired } from "@/lib/payments/collection-form"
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

const paymentFields = z.object({
  athleteId: z.string().uuid({ message: "Scegli un'allieva" }),
  parentId: z.string().uuid().optional().or(z.literal("")),
  // Scadenze che il pagamento chiude: anche più d'una, una sola ricevuta.
  // Vuoto = pagamento libero (es. lezione di prova), e va detto con
  // freePayment: un mese dimenticato non deve passare per un «Altro».
  paymentScheduleIds: z
    .array(uuidSchema)
    .max(24, "Troppe scadenze in un solo pagamento"),
  freePayment: z.boolean().optional(),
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

const DESCRIPTION_REQUIRED_MESSAGE =
  "Scrivi la descrizione: è quella stampata sulla ricevuta"

type PaymentFields = z.infer<typeof paymentFields>

function checkFreePayment(
  values: PaymentFields,
  ctx: z.core.$RefinementCtx<PaymentFields>,
): void {
  if (values.paymentScheduleIds.length > 0) return
  if (!values.freePayment) {
    ctx.addIssue({
      code: "custom",
      path: ["paymentScheduleIds"],
      message: "Spunta i contributi da incassare, oppure «Non è un contributo in elenco»",
    })
  } else if (
    descriptionRequired({ feeType: values.feeType, scheduleCount: 0 }) &&
    !values.notes
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["notes"],
      message: DESCRIPTION_REQUIRED_MESSAGE,
    })
  }
}

// I campi del modulo. La chiave non è un campo: la aggiunge chi invia
export const paymentFormSchema = paymentFields.superRefine(checkFreePayment)

export const paymentCreateSchema = paymentFields
  .extend({ idempotencyKey: idempotencyKeySchema })
  .superRefine(checkFreePayment)

const paymentUpdateFields = z.object({
  notes: z.string().trim().max(500).optional(),
})

// La modifica tocca solo la nota. Dove è la descrizione obbligatoria della
// ricevuta non si può svuotare, come all'inserimento
export function paymentUpdateSchema(required: boolean) {
  return paymentUpdateFields.refine((v) => !required || Boolean(v.notes), {
    path: ["notes"],
    message: DESCRIPTION_REQUIRED_MESSAGE,
  })
}

export const paymentReverseSchema = z.object({
  reversalReason: z
    .string()
    .trim()
    .min(3, "Motivo storno obbligatorio (min 3 caratteri)")
    .max(500, "Motivo troppo lungo (max 500 caratteri)"),
})

export type PaymentFormValues = z.infer<typeof paymentFormSchema>
export type PaymentCreateValues = z.infer<typeof paymentCreateSchema>
export type PaymentUpdateValues = z.infer<typeof paymentUpdateFields>
export type PaymentReverseValues = z.infer<typeof paymentReverseSchema>
