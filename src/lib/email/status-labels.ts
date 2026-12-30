import { EmailStatus } from "@prisma/client"

// Lo stato di un'email come si legge a schermo, uguale in ogni elenco
export const EMAIL_STATUS_LABELS: Record<EmailStatus, string> = {
  PENDING: "In attesa",
  SENT: "Inviata",
  DELIVERED: "Consegnata",
  OPENED: "Aperta",
  BOUNCED: "Respinta",
  COMPLAINED: "Segnata come spam",
  FAILED: "Non inviata",
}
