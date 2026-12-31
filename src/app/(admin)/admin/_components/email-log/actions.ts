"use server"

import { revalidatePath } from "next/cache"

import { EmailStatus, EmailTrigger, type EmailLog } from "@prisma/client"

import { isPersonalLinkMilestone } from "@/lib/auth/access-status-types"
import { requireAdmin } from "@/lib/auth/require-admin"
import { sendFailureReason } from "@/lib/email/failure-reason"
import { prisma } from "@/lib/prisma"
import { sendReceiptEmailCore } from "@/lib/receipts/send-receipt-email"
import { RECEIPT_EMAIL_TEMPLATE_SLUG } from "@/lib/resend/template-usage"
import { emailQuotaBlock } from "@/lib/resend/send-quota"
import { sendEmail } from "@/lib/resend/send-email"
import { reminderBlocker } from "@/lib/scadenze/still-due"

export type ResendEmailResult = {
  ok: boolean
  error?: string
}

export async function resendFromLog(
  logId: string,
): Promise<ResendEmailResult> {
  const admin = await requireAdmin()

  const log = await prisma.emailLog.findUnique({
    where: { id: logId },
  })

  if (!log) {
    return { ok: false, error: "Email non trovata: ricarica la pagina" }
  }

  if (log.status !== EmailStatus.FAILED) {
    return {
      ok: false,
      error: "Si reinviano solo le email non inviate",
    }
  }

  // Il link personale non è salvato nel log: reinviare il corpo manderebbe
  // un'email inutilizzabile.
  if (isPersonalLinkMilestone(log.milestoneKey)) {
    return {
      ok: false,
      error:
        "Questa email conteneva un link personale non salvato: usa «Reinvia accesso» dalla scheda.",
    }
  }

  // La ricevuta passa dall'invio delle ricevute: rimette l'allegato, rifà i
  // controlli (annullata, email del pagante) e scrive log e audit da sé
  if (log.receiptId) {
    const sent = await sendReceiptEmailCore({
      receiptId: log.receiptId,
      adminUserId: admin.userId,
    })
    revalidateLogPages(log)
    revalidatePath("/admin/receipts")
    revalidatePath("/admin/payments")
    return sent.ok ? { ok: true } : { ok: false, error: sent.error }
  }
  // Senza il collegamento alla ricevuta l'allegato non si può ricostruire
  if (log.templateSlug === RECEIPT_EMAIL_TEMPLATE_SLUG) {
    return {
      ok: false,
      error: "Questa email aveva una ricevuta allegata: inviala da Ricevute.",
    }
  }

  // Un sollecito per famiglia elenca più rate e lascia una riga per rata, con
  // lo stesso testo: vanno ricontrollate tutte, non solo questa
  const logs = log.paymentScheduleId ? await sameEmailLogs(log) : [log]
  if (log.paymentScheduleId) {
    const schedules = await prisma.paymentSchedule.findMany({
      where: {
        id: { in: logs.flatMap((l) => l.paymentScheduleId ?? []) },
      },
      select: { id: true, status: true, dueDate: true },
    })
    const own = schedules.find((s) => s.id === log.paymentScheduleId)
    if (!own) return { ok: false, error: "La rata non esiste più." }
    const blocker = reminderBlocker(own)
    if (blocker) return { ok: false, error: blocker }
    if (schedules.some((s) => reminderBlocker(s) !== null)) {
      return {
        ok: false,
        error:
          "Una delle rate elencate in questa email è già incassata, non più dovuta o non ancora scaduta: manda un sollecito nuovo da Scadenze.",
      }
    }
  }

  const quotaError = await emailQuotaBlock(1)
  if (quotaError) return { ok: false, error: quotaError }

  const result = await sendEmail({
    to: log.recipientEmail,
    subject: log.subject,
    html: log.bodyHtml,
    text: log.bodyText ?? undefined,
  })

  await prisma.emailLog.createMany({
    data: logs.map((log) => ({
      sentBy: admin.userId,
      recipientEmail: log.recipientEmail,
      recipientName: log.recipientName,
      templateSlug: log.templateSlug,
      subject: log.subject,
      bodyHtml: log.bodyHtml,
      bodyText: log.bodyText,
      athleteId: log.athleteId,
      parentId: log.parentId,
      paymentScheduleId: log.paymentScheduleId,
      status: result.success ? EmailStatus.SENT : EmailStatus.FAILED,
      providerId: result.success ? result.providerId : null,
      errorMessage: result.success ? null : result.error,
      triggeredBy: EmailTrigger.ADMIN_MANUAL,
      // La chiave resta quella dell'originale: è da lì che l'invito a uno
      // stage risulta già mandato, e senza partirebbe una seconda volta
      milestoneKey: log.milestoneKey,
    })),
  })

  for (const l of logs) revalidateLogPages(l)
  if (log.paymentScheduleId) revalidatePath("/admin/scadenze")

  return result.success
    ? { ok: true }
    : { ok: false, error: `Email non inviata: ${sendFailureReason(result.error)}` }
}

// Le righe della stessa email fallita, una per rata. Quelle fallite non hanno
// un providerId in comune: le uniscono destinatario, testo e momento.
async function sameEmailLogs(log: EmailLog): Promise<EmailLog[]> {
  const WINDOW_MS = 5_000
  const rows = await prisma.emailLog.findMany({
    where: {
      status: EmailStatus.FAILED,
      recipientEmail: log.recipientEmail,
      bodyHtml: log.bodyHtml,
      sentAt: {
        gte: new Date(log.sentAt.getTime() - WINDOW_MS),
        lte: new Date(log.sentAt.getTime() + WINDOW_MS),
      },
      paymentScheduleId: { not: null },
    },
  })
  return [
    ...new Map([...rows, log].map((l) => [l.paymentScheduleId, l])).values(),
  ]
}

function revalidateLogPages(log: {
  athleteId: string | null
  parentId: string | null
}): void {
  if (log.athleteId) revalidatePath(`/admin/athletes/${log.athleteId}`)
  if (log.parentId) revalidatePath(`/admin/parents/${log.parentId}`)
}
