import type { ReceiptDeliveryFilter } from "../queries"

// Fuori dal componente client: li legge anche la pagina, sul server
export const RECEIPT_FILTER_LABELS: Record<ReceiptDeliveryFilter, string> = {
  "da-consegnare": "Da consegnare",
  consegnate: "Consegnate",
  annullate: "Annullate",
  tutte: "Tutte",
}
