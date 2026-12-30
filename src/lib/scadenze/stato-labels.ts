import type { ScadenzeStatoFilter } from "@/app/(admin)/admin/scadenze/queries"

// Etichette corte: a 1024 px quelle lunghe si troncavano a metà parola.
// Qui e non nei chip: le usa anche l'elenco vuoto, che è reso sul server
export const SCADENZE_STATO_LABELS: Record<ScadenzeStatoFilter, string> = {
  DEFAULT: "Da sollecitare",
  IN_RITARDO: "In ritardo",
  IN_SCADENZA_7GG: "Entro 7 giorni",
  TUTTE: "Tutte",
}
