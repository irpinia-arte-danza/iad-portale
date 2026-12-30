import "server-only"

import { AuditAction, EmailStatus } from "@prisma/client"

import { prisma } from "@/lib/prisma"

import {
  NEVER_REMINDED,
  summarizeReminders,
  type ReminderSummary,
  type ReminderTrace,
} from "./reminder-trace"

/**
 * I solleciti di ogni rata: email partite e chat di WhatsApp aperte. Una
 * lettura sola per elenco, scheda allieva, pannello ed esportazione.
 */
export async function loadReminderTraces(
  scheduleIds: string[],
): Promise<Map<string, ReminderTrace[]>> {
  const traces = new Map<string, ReminderTrace[]>()
  if (scheduleIds.length === 0) return traces

  const [emails, chats] = await Promise.all([
    prisma.emailLog.findMany({
      where: {
        paymentScheduleId: { in: scheduleIds },
        // Gli invii falliti non contano: nessuno li ha ricevuti
        status: { not: EmailStatus.FAILED },
      },
      select: { paymentScheduleId: true, sentAt: true },
    }),
    // Le chat aperte non sono email: stanno in AuditLog, come la ricevuta
    // condivisa
    prisma.auditLog.findMany({
      where: {
        action: AuditAction.REMINDER_WHATSAPP_OPENED,
        entityType: "PaymentSchedule",
        entityId: { in: scheduleIds },
      },
      select: { entityId: true, createdAt: true },
    }),
  ])

  const add = (id: string | null, trace: ReminderTrace) => {
    if (id) traces.set(id, [...(traces.get(id) ?? []), trace])
  }
  for (const e of emails) add(e.paymentScheduleId, { at: e.sentAt, channel: "EMAIL" })
  for (const c of chats) add(c.entityId, { at: c.createdAt, channel: "WHATSAPP" })
  return traces
}

export async function loadReminderSummaries(
  scheduleIds: string[],
): Promise<Record<string, ReminderSummary>> {
  const traces = await loadReminderTraces(scheduleIds)
  return Object.fromEntries(
    scheduleIds.map((id) => {
      const own = traces.get(id)
      return [id, own ? summarizeReminders(own) : NEVER_REMINDED]
    }),
  )
}
