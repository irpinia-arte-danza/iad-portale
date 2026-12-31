import "server-only"

import { prisma } from "@/lib/prisma"

import { quotaMessage, type EmailQuota } from "./quota-message"

// ─────────────────────────────────────────────────────────────────────────
// Quante email si possono ancora mandare: il controllo unico prima di ogni
// invio (ricevute, solleciti, certificati, stage, inviti).
//
// Piano Free di Resend: 100 email al giorno e 3.000 al mese. Il giorno è
// quello UTC: il conto riparte all'una di notte in Italia, alle due d'estate
// (resend.com/docs/knowledge-base/account-quotas-and-limits).
//
// Si contano le email davvero partite: una per providerId, perché un
// sollecito con tre rate lascia tre righe in EmailLog ma è una email sola, e
// niente di quello che è fallito. Resta una stima: per Resend contano anche
// le email ricevute sul dominio e quelle mandate altrove con la stessa
// chiave. L'ultima parola è sua, e l'invio si ferma comunque sul suo errore.
//
// Non passano da qui il recupero password e gli avvisi di sicurezza: una
// stima nostra non deve lasciare qualcuno fuori dal portale.
// ─────────────────────────────────────────────────────────────────────────

const DAILY_LIMIT = 100
const MONTHLY_LIMIT = 3000

export async function getEmailQuota(): Promise<EmailQuota> {
  const [row] = await prisma.$queryRaw<{ today: bigint; month: bigint }[]>`
    SELECT
      count(DISTINCT coalesce(provider_id, id::text)) FILTER (
        WHERE sent_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
      )::bigint AS today,
      count(DISTINCT coalesce(provider_id, id::text))::bigint AS month
    FROM email_logs
    WHERE status <> 'FAILED'
      AND sent_at >= date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
  `
  const today = Number(row?.today ?? 0)
  const month = Number(row?.month ?? 0)
  return {
    dailyLimit: DAILY_LIMIT,
    sentToday: today,
    remainingToday: Math.max(0, DAILY_LIMIT - today),
    remainingMonth: Math.max(0, MONTHLY_LIMIT - month),
  }
}

// Perché questo invio non può partire, o null. Va chiamato prima di comporre
// e di scrivere qualsiasi traccia.
export async function emailQuotaBlock(
  count: number,
  { selectable = true }: { selectable?: boolean } = {},
): Promise<string | null> {
  if (count <= 0) return null
  return quotaMessage(count, await getEmailQuota(), selectable)
}
