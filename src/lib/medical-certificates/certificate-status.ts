import type { Prisma } from "@prisma/client"

import {
  classifyExpiry,
  compareByExpiry,
  daysUntilExpiry,
  EXPIRY_WARNING_DAYS,
  type ExpiryStatus,
} from "@/lib/utils/expiry-status"

// Stato del certificato medico: ricavato a ogni lettura dalla scadenza del
// certificato corrente, mai salvato in DB. Unica versione per scheda allieva,
// riepilogo certificati, promemoria, lista allieve e pagina insegnante.
//
// Il calcolo vero vive in `@/lib/utils/expiry-status`, condiviso con le
// tessere ENDAS/CSEN: qui restano solo i nomi con cui il resto del codice lo
// chiama da sempre, e l'ordinamento specifico di MedicalCertificate.
export type CertStatus = ExpiryStatus

// Entro questi giorni dalla scadenza il certificato è "In scadenza"
export const CERT_EXPIRY_WARNING_DAYS = EXPIRY_WARNING_DAYS

export { daysUntilExpiry }

export const classifyCert = classifyExpiry

// Certificato corrente = quello emesso più di recente, fra quelli non
// cestinati; a parità di emissione, l'ultimo inserito. Le query e il confronto
// usano lo stesso ordine. Non la scadenza più lontana: un anno scritto male
// (2036 per 2026) restava in vigore per sempre. Non l'ultimo inserito in
// assoluto: un certificato vecchio caricato per archivio non sostituisce
// quello di quest'anno. L'emissione nel futuro la rifiuta medicalCertSchema.
//
// Le tessere restano sulla scadenza (compareCurrentFirst): le date le legge
// il sistema dal PDF, non si scrivono a mano.
export const CURRENT_CERTIFICATE_ORDER: Prisma.MedicalCertificateOrderByWithRelationInput[] =
  [{ issueDate: "desc" }, { createdAt: "desc" }]

export function compareCurrentCertificate(
  a: { issueDate: Date; createdAt: Date },
  b: { issueDate: Date; createdAt: Date },
): number {
  return (
    new Date(b.issueDate).getTime() - new Date(a.issueDate).getTime() ||
    new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  )
}

// Ordine della lista allieve per certificato: prima chi non ce l'ha, poi per
// scadenza crescente (i certificati scaduti da più tempo in cima).
export const compareByCertificateExpiry = compareByExpiry
