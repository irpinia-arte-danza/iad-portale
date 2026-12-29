import type { PaymentMethod } from "@prisma/client"

// Detraibilità della ricevuta: metodo di pagamento ed età dell'allieva.
//
// Tracciabilità del pagamento ai fini della detrazione del 19% per l'attività
// sportiva dei ragazzi: dal 2020 (art. 1 c. 679 L. 160/2019) spetta solo con
// pagamento tracciabile. File puro (niente "use server", niente server-only):
// lo usano il PDF, l'anteprima di emissione e i test.
//
// Il Record copre ogni valore dell'enum: un metodo nuovo (per esempio
// l'assegno, oggi non previsto) non compila finché non si decide qui.
const TRACEABLE_BY_METHOD: Record<PaymentMethod, boolean> = {
  CASH: false,
  TRANSFER: true,
  POS: true,
  SUMUP_LINK: true,
  // "Altro" non si può dichiarare tracciabile senza sapere cos'è
  OTHER: false,
}

export function isTraceablePaymentMethod(method: PaymentMethod): boolean {
  return TRACEABLE_BY_METHOD[method]
}

// Ricevuta che copre più pagamenti: la dicitura di detraibilità si riferisce
// all'intero importo, quindi vale solo se TUTTI i pagamenti sono tracciabili.
// Nessuna formula parziale ("detraibile per la quota di X euro").
export function areAllPaymentsTraceable(
  methods: readonly PaymentMethod[],
): boolean {
  return methods.length > 0 && methods.every(isTraceablePaymentMethod)
}

// Età per la detrazione: fra 5 e 18 anni COMPIUTI NELL'ANNO SOLARE del
// pagamento, estremi compresi. Chi compie 18 anni a marzo resta detraibile
// fino a dicembre; chi ne compie 5 a dicembre lo è già da gennaio.
//
// CRITERIO PROVVISORIO: va confermato dal commercialista. Se cambia, si
// cambia qui e in deductionOutcome.
export const DEDUCTION_AGE_RANGE = { min: 5, max: 18 } as const

export type DeductionOutcome =
  | "DEDUCTIBLE"
  | "ADULT"
  | "TOO_YOUNG"
  | "NOT_TRACEABLE"

export type DeductionInput = {
  methods: readonly PaymentMethod[]
  // Colonne @db.Date: giorni UTC
  dateOfBirth: Date
  paymentDate: Date
}

// L'età viene prima del metodo: per un'adulta è quella la ragione da dire,
// e cambiare metodo di pagamento non la renderebbe detraibile.
export function deductionOutcome(input: DeductionInput): DeductionOutcome {
  const age =
    input.paymentDate.getUTCFullYear() - input.dateOfBirth.getUTCFullYear()
  if (age > DEDUCTION_AGE_RANGE.max) return "ADULT"
  if (age < DEDUCTION_AGE_RANGE.min) return "TOO_YOUNG"
  return areAllPaymentsTraceable(input.methods) ? "DEDUCTIBLE" : "NOT_TRACEABLE"
}

export type ReceiptPaymentNotice =
  | { kind: "TAX_DEDUCTION" }
  | { kind: "PAYMENT_METHOD"; methods: PaymentMethod[] }

// Cosa stampare in calce alla ricevuta: la dicitura di detraibilità se la
// spesa è detraibile (età e metodo), altrimenti una riga neutra con i metodi
// usati, senza alcun riferimento alla detrazione.
export function receiptPaymentNotice(
  input: DeductionInput,
): ReceiptPaymentNotice {
  if (deductionOutcome(input) === "DEDUCTIBLE") return { kind: "TAX_DEDUCTION" }
  return { kind: "PAYMENT_METHOD", methods: [...new Set(input.methods)] }
}
