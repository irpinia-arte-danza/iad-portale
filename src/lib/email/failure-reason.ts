import type { EmailStatus } from "@prisma/client"

// Perché un'email non è partita o è tornata indietro, in parole che si
// capiscono. Il testo del provider resta in EmailLog.errorMessage: al browser
// arriva solo una di queste etichette.
export const EMAIL_FAILURE_REASONS = {
  INVALID_ADDRESS: "indirizzo non valido",
  MAILBOX: "casella piena o inesistente",
  LIMIT: "limite di invii raggiunto",
  UNREACHABLE: "servizio email non raggiungibile",
  OTHER: "errore del servizio email",
} as const

export type EmailFailureReason =
  (typeof EMAIL_FAILURE_REASONS)[keyof typeof EMAIL_FAILURE_REASONS]

// Messaggi dell'API di Resend (resend.com/docs/api-reference/errors) e del suo
// client quando la rete non risponde, più i codici dell'evento email.failed
// (reached_daily_quota). L'ordine conta.
const SEND_ERRORS: [RegExp, EmailFailureReason][] = [
  [/quota|too many requests|rate.?limit/i, EMAIL_FAILURE_REASONS.LIMIT],
  // Solo il campo `to`: un mittente sbagliato è un guasto nostro, non
  // dell'indirizzo della famiglia
  [/invalid[\s_]+[`'"]?(to|recipients?)[`'"]?([\s_]+(field|address)|$)/i, EMAIL_FAILURE_REASONS.INVALID_ADDRESS],
  [
    /unable to fetch|fetch failed|could not be resolved|temporarily unavailable|service_unavailable|time[d ]?-?\s?out|ECONN|ENOTFOUND|EAI_AGAIN|socket hang up|network/i,
    EMAIL_FAILURE_REASONS.UNREACHABLE,
  ],
]

// Rifiuti del server di chi riceve. Il webhook salva «tipo/sottotipo:
// messaggio» (resend.com/docs/dashboard/emails/email-bounces); le righe più
// vecchie hanno solo «tipo: messaggio».
const BOUNCES: [RegExp, EmailFailureReason][] = [
  // Il messaggio è stato rifiutato per com'è fatto: la casella esiste
  [
    /MessageTooLarge|ContentRejected|AttachmentRejected|MessageRejected|\bspam\b|blocked|\bpolicy\b/i,
    EMAIL_FAILURE_REASONS.OTHER,
  ],
  [
    /\b5\.1\.[23]\b|domain (was )?not found|domain does not exist|bad address syntax/i,
    EMAIL_FAILURE_REASONS.INVALID_ADDRESS,
  ],
  // Permanent copre anche Suppressed: un indirizzo che aveva già respinto
  [
    /^(permanent|hard)\b|MailboxFull|\b[45]\.(1\.1|2\.[12])\b|over ?quota|(mailbox|inbox)\b.*\bfull|user unknown|(does not|doesn't) exist/i,
    EMAIL_FAILURE_REASONS.MAILBOX,
  ],
]

function firstMatch(
  rules: [RegExp, EmailFailureReason][],
  text: string | null | undefined,
): EmailFailureReason {
  const found = text ? rules.find(([pattern]) => pattern.test(text)) : undefined
  return found?.[1] ?? EMAIL_FAILURE_REASONS.OTHER
}

// Errore dell'invio, prima ancora di partire
export function sendFailureReason(error: string | null | undefined): EmailFailureReason {
  return firstMatch(SEND_ERRORS, error)
}

// null quando lo stato non è un insuccesso
export function emailFailureReason(
  status: EmailStatus,
  errorMessage: string | null,
): EmailFailureReason | null {
  if (status === "FAILED") return sendFailureReason(errorMessage)
  if (status === "BOUNCED") return firstMatch(BOUNCES, errorMessage)
  return null
}

// Da usare sulle righe prima di mandarle al browser: toglie il testo grezzo
export function withFailureReason<
  T extends { status: EmailStatus; errorMessage: string | null },
>(row: T): Omit<T, "errorMessage"> & { failureReason: EmailFailureReason | null } {
  const { errorMessage, ...rest } = row
  return { ...rest, failureReason: emailFailureReason(row.status, errorMessage) }
}

// Testo del rifiuto da salvare in EmailLog
export function bounceLogMessage(bounce: {
  type?: string
  subType?: string
  message?: string
}): string {
  const kind = [bounce.type ?? "unknown", bounce.subType].filter(Boolean).join("/")
  return `${kind}: ${bounce.message ?? "no detail"}`
}
