import type { ScadenzeStatoFilter } from "@/app/(admin)/admin/scadenze/queries"

// Qui e non nei chip: le usa anche l'elenco vuoto, che è reso sul server
export const SCADENZE_STATO_LABELS: Record<ScadenzeStatoFilter, string> = {
  IN_RITARDO: "In ritardo",
  NON_SOLLECITATE: "Non sollecitate da 7 giorni",
  IN_SCADENZA_7GG: "In scadenza",
  TUTTE: "Tutte",
}

// L'elenco vuoto senza ricerca né altri filtri: è una buona notizia, e va
// detta per quello che è
export const SCADENZE_EMPTY: Record<
  ScadenzeStatoFilter,
  { title: string; text: string }
> = {
  IN_RITARDO: {
    title: "Nessuna rata in ritardo",
    text: "Quelle che scadono nei prossimi 7 giorni sono in «In scadenza».",
  },
  NON_SOLLECITATE: {
    title: "Nessuna rata da risollecitare",
    text: "Chi è in ritardo è già stato sollecitato negli ultimi 7 giorni, oppure non c'è nessun ritardo.",
  },
  IN_SCADENZA_7GG: {
    title: "Niente in scadenza",
    text: "Nessuna rata scade nei prossimi 7 giorni.",
  },
  TUTTE: {
    title: "Nessuna scadenza aperta",
    text: "Tutti i contributi risultano incassati.",
  },
}
