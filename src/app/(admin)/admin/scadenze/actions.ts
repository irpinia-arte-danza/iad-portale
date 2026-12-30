"use server"

import { revalidatePath } from "next/cache"

import {
  AuditAction,
  EmailCategory,
  EmailStatus,
  EmailTrigger,
  Prisma,
  ScheduleStatus,
} from "@prisma/client"

import { sendFailureReason } from "@/lib/email/failure-reason"
import { logError } from "@/lib/logging/log-error"
import { prisma } from "@/lib/prisma"
import { REQUEST_SCOPE_CONTRIBUTION } from "@/lib/medical-certificates/request-trace"
import {
  CERT_TEMPLATE_SLUGS,
  REMINDER_TEMPLATE_CATEGORIES,
} from "@/lib/resend/template-usage"
import { requireAdmin } from "@/lib/auth/require-admin"
import {
  resolveCommunicationContact,
  resolveCommunicationRecipient,
} from "@/lib/communications/recipient"
import { academicYearSlashLabel } from "@/lib/fees/association-fee"
import { renderTemplate } from "@/lib/resend/render-template"
import { sendBatch, type BatchItem } from "@/lib/resend/send-batch"
import { groupByPayer } from "@/lib/scadenze/payer-grouping"
import {
  formatList,
  leftOutLabel,
  resolveReminderTarget,
  type LeftOutReason,
  type PlanPerson,
} from "@/lib/scadenze/reminder-plan"
import { reminderWhatsappText } from "@/lib/scadenze/reminder-text"
import { reminderBlocker } from "@/lib/scadenze/still-due"
import { FEE_TYPE_LABELS } from "@/lib/schemas/payment"
import { uuidSchema } from "@/lib/schemas/common"
import { formatEuro, formatMeseIt } from "@/lib/utils/format"
import { withActiveCourseOrAssociationScheduleFilter } from "@/lib/queries/active-schedule-filter"

const DATE_IT = new Intl.DateTimeFormat("it-IT", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
})


function startOfUTCToday(): Date {
  const now = new Date()
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  )
}

// Allieva e genitore di riferimento: dall'iscrizione al corso per le mensili,
// direttamente dall'allieva per la quota associativa.
const SCHEDULE_ATHLETE_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  // Destinataria quando non ha genitori collegati (corso adulti)
  email: true,
  phone: true,
  // Serve al limite dei 18 anni per il ripiego sull allieva
  dateOfBirth: true,
  parentRelations: {
    where: { parent: { deletedAt: null } },
    orderBy: [{ isPrimaryPayer: "desc" }, { isPrimaryContact: "desc" }],
    take: 1,
    select: {
      parent: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          phone: true,
        },
      },
    },
  },
} satisfies Prisma.AthleteSelect

const SCHEDULE_INCLUDE = {
  courseEnrollment: {
    select: {
      course: { select: { name: true } },
      athlete: { select: SCHEDULE_ATHLETE_SELECT },
    },
  },
  athlete: { select: SCHEDULE_ATHLETE_SELECT },
  academicYear: { select: { label: true } },
} satisfies Prisma.PaymentScheduleInclude

// Variabile {mese} dei template ("la quota di {mese} per {allieva_nome}"):
// il mese della scadenza per le mensili, "iscrizione 2026/2027" per il
// contributo annuale, così si legge «il contributo di iscrizione 2026/2027».
function reminderPeriod(schedule: {
  feeType: string
  dueDate: Date
  academicYear: { label: string }
}): string {
  if (schedule.feeType === "ASSOCIATION") {
    return `iscrizione ${academicYearSlashLabel(schedule.academicYear.label)}`
  }
  return formatMeseIt(schedule.dueDate)
}

export async function getScadenzeCSVData(
  scheduleIds: string[],
): Promise<{ headers: string[]; rows: string[][] }> {
  await requireAdmin()

  if (scheduleIds.length === 0) {
    return { headers: [], rows: [] }
  }

  const schedules = await prisma.paymentSchedule.findMany({
    where: withActiveCourseOrAssociationScheduleFilter({
      id: { in: scheduleIds },
      status: ScheduleStatus.DUE,
    }),
    orderBy: { dueDate: "asc" },
    include: SCHEDULE_INCLUDE,
  })

  const emailAggregates = await prisma.emailLog.groupBy({
    by: ["paymentScheduleId"],
    where: {
      paymentScheduleId: { in: scheduleIds },
      // Un invio fallito non è un sollecito: la famiglia non ha ricevuto nulla
      status: { not: EmailStatus.FAILED },
    },
    _count: { _all: true },
    _max: { sentAt: true },
  })

  const emailMap = new Map<string, { count: number; lastSent: Date | null }>()
  for (const agg of emailAggregates) {
    if (!agg.paymentScheduleId) continue
    emailMap.set(agg.paymentScheduleId, {
      count: agg._count._all,
      lastSent: agg._max.sentAt,
    })
  }

  const today = startOfUTCToday()

  const headers = [
    "Allieva",
    "Contatto",
    "Email",
    "Telefono",
    "Corso / causale",
    "Importo",
    "Scadenza",
    "Giorni ritardo",
    "Ultimo sollecito",
    "Email inviate",
  ]

  const rows = schedules.flatMap((s) => {
    const athlete = s.courseEnrollment?.athlete ?? s.athlete
    if (!athlete) return []

    const parent = athlete.parentRelations[0]?.parent ?? null
    // Chi riceverebbe il sollecito: il genitore, o l'allieva se non ne ha
    const contact = resolveCommunicationRecipient(athlete)
    const email = emailMap.get(s.id)

    const dueUTC = new Date(
      Date.UTC(
        s.dueDate.getUTCFullYear(),
        s.dueDate.getUTCMonth(),
        s.dueDate.getUTCDate(),
      ),
    )
    const giorniRitardo = Math.round(
      (today.getTime() - dueUTC.getTime()) / (1000 * 60 * 60 * 24),
    )

    return [
      [
        `${athlete.lastName} ${athlete.firstName}`,
        contact.ok ? contact.recipient.name : "—",
        contact.ok ? contact.recipient.email : "",
        parent?.phone ?? "",
        s.courseEnrollment?.course.name ?? s.notes ?? "—",
        formatEuro(s.amountCents),
        DATE_IT.format(s.dueDate),
        String(giorniRitardo),
        email?.lastSent ? DATE_IT.format(email.lastSent) : "",
        String(email?.count ?? 0),
      ],
    ]
  })

  return { headers, rows }
}

export type ReminderTemplateOption = {
  slug: string
  name: string
  subject: string
  category: EmailCategory
}

export async function listReminderTemplates(): Promise<ReminderTemplateOption[]> {
  await requireAdmin()

  const templates = await prisma.emailTemplate.findMany({
    where: {
      isActive: true,
      category: { in: REMINDER_TEMPLATE_CATEGORIES },
      // I testi dei certificati sono promemoria anche loro, ma parlano
      // d'altro: per un contributo non si propongono
      slug: { notIn: CERT_TEMPLATE_SLUGS },
    },
    orderBy: [{ category: "asc" }, { name: "asc" }],
    select: {
      slug: true,
      name: true,
      subject: true,
      category: true,
    },
  })

  return templates
}

export type ReminderPreview = {
  scheduleId: string
  recipientEmail: string | null
  // Serve a comporre il link di WhatsApp: il messaggio lo manda Giuseppina
  recipientPhone: string | null
  recipientName: string
  athleteName: string
  subject: string
  bodyHtml: string
  bodyText: string | null
  // Lo stesso testo del modello, in chiaro, da mandare su WhatsApp
  whatsappText: string
  warning?: string
}

// Il motivo torna come dato e non come eccezione: in produzione Next nasconde
// il testo degli errori lanciati dalle server action
export type ReminderPreviewResult =
  | { ok: true; preview: ReminderPreview }
  | { ok: false; error: string }

export async function previewReminder(
  scheduleId: string,
  templateSlug: string,
): Promise<ReminderPreviewResult> {
  await requireAdmin()

  const schedule = await prisma.paymentSchedule.findFirst({
    where: withActiveCourseOrAssociationScheduleFilter({
      id: scheduleId,
    }),
    include: SCHEDULE_INCLUDE,
  })

  if (!schedule) {
    return { ok: false, error: "Scadenza non trovata" }
  }
  // La pagina può essere vecchia: lo stato vale quello di adesso
  const blocker = reminderBlocker(schedule)
  if (blocker) return { ok: false, error: blocker }

  const athlete = schedule.courseEnrollment?.athlete ?? schedule.athlete
  if (!athlete) {
    return { ok: false, error: "Scadenza non collegata a un'allieva" }
  }

  // Genitore, oppure l'allieva se è maggiorenne e non ne ha: mai i recapiti
  // di una minorenne
  const contact = resolveCommunicationContact(athlete)
  const athleteName = `${athlete.firstName} ${athlete.lastName}`
  const recipientName = contact?.name ?? athleteName

  const vars = {
    genitore_nome: recipientName,
    allieva_nome: athleteName,
    importo: formatEuro(schedule.amountCents),
    data_scadenza: schedule.dueDate.toLocaleDateString("it-IT", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }),
    mese: reminderPeriod(schedule),
    corso_nome: schedule.courseEnrollment?.course.name ?? "",
    tipo_quota: FEE_TYPE_LABELS[schedule.feeType] ?? "",
    // Anche con una rata sola: l'anteprima deve mostrare quello che il
    // destinatario leggerà, e l'invio riempie sempre questa variabile
    elenco_rate: `${athleteName} — ${reminderPeriod(schedule)}: ${formatEuro(schedule.amountCents)}`,
  }

  const rendered = await renderTemplate(templateSlug, vars)

  // Lo stesso controllo dell'invio: l'avviso dice quello che succederà
  const resolved = resolveCommunicationRecipient(athlete)

  return {
    ok: true,
    preview: {
      scheduleId: schedule.id,
      recipientEmail: contact?.email ?? null,
      recipientPhone: contact?.phone ?? null,
      recipientName,
      athleteName,
      subject: rendered.subject,
      bodyHtml: rendered.bodyHtml,
      bodyText: rendered.bodyText,
      whatsappText: reminderWhatsappText(rendered),
      warning: resolved.ok
        ? undefined
        : `${resolved.message}. L'email non partirà.`,
    },
  }
}

/**
 * Sollecito aperto su WhatsApp.
 *
 * Non invia niente: registra che la chat è stata aperta dal gestionale con il
 * messaggio già scritto. Che poi il messaggio sia partito non lo sappiamo —
 * wa.me apre WhatsApp e lì il gestionale non vede più niente — ed è lo stesso
 * motivo per cui la ricevuta condivisa si traccia così (RECEIPT_SHARED).
 *
 * Se nel frattempo la rata è stata incassata non registra niente, e torna il
 * motivo da mostrare.
 */
export async function recordWhatsappReminder(
  scheduleId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { userId } = await requireAdmin()

  const idParsed = uuidSchema.safeParse(scheduleId)
  if (!idParsed.success) return { ok: false, error: "Scadenza non valida" }

  const schedule = await prisma.paymentSchedule.findFirst({
    where: withActiveCourseOrAssociationScheduleFilter({ id: idParsed.data }),
    include: SCHEDULE_INCLUDE,
  })
  if (!schedule) return { ok: false, error: "Scadenza non trovata" }
  const blocker = reminderBlocker(schedule)
  if (blocker) return { ok: false, error: blocker }

  const athlete = schedule.courseEnrollment?.athlete ?? schedule.athlete
  const contact = athlete ? resolveCommunicationContact(athlete) : null
  if (!contact?.phone) {
    return { ok: false, error: "Nessun telefono a cui scrivere" }
  }

  await prisma.auditLog.create({
    data: {
      userId,
      action: AuditAction.REMINDER_WHATSAPP_OPENED,
      entityType: "PaymentSchedule",
      entityId: idParsed.data,
      changes: {
        // La stessa azione traccia anche le richieste del certificato: le
        // distingue l'ambito (le righe vecchie, senza, sono contributi)
        ambito: REQUEST_SCOPE_CONTRIBUTION,
        athleteId: athlete?.id ?? null,
        // Il nome di chi si è scelto di contattare, non il numero: a cosa è
        // servito si capisce, i dati di contatto restano in anagrafica
        destinatario: contact.name,
        periodo: reminderPeriod(schedule),
      },
    },
  })

  revalidatePath("/admin/scadenze")
  return { ok: true }
}

export type SendReminderResult = {
  scheduleId: string
  recipientEmail: string
  recipientName: string
  status: "SENT" | "FAILED" | "SKIPPED"
  error?: string
  providerId?: string
}

export type SendReminderBatchResponse = {
  results: SendReminderResult[]
  // Per rata: una famiglia con due mesi conta due
  summary: { sent: number; failed: number; skipped: number }
  // Per email, cioè per famiglia: è il numero che stava sul tasto
  emails: { sent: number; failed: number }
  // I nomi delle famiglie a cui l'email non è partita per un errore
  failedNames: string | null
  // Chi è rimasto fuori e perché, con i nomi
  leftOut: string | null
  transportError?: string
}

type ReminderSchedule = Prisma.PaymentScheduleGetPayload<{
  include: typeof SCHEDULE_INCLUDE
}>

// Senza filtro sullo stato: le rate incassate nel frattempo restano fuori
// dicendo perché, invece di sparire dal riepilogo
async function findReminderSchedules(
  scheduleIds: string[],
): Promise<ReminderSchedule[]> {
  return prisma.paymentSchedule.findMany({
    where: withActiveCourseOrAssociationScheduleFilter({
      id: { in: scheduleIds },
    }),
    orderBy: { dueDate: "asc" },
    include: SCHEDULE_INCLUDE,
  })
}

type ResolvedReminder = {
  scheduleId: string
  athleteId: string
  athleteName: string
  parentId: string | null
  recipientEmail: string
  recipientName: string
  periodo: string
  amountCents: number
  dueDate: Date
  courseName: string
  feeTypeLabel: string
}

// Usata sia per dire quante email partiranno sia per mandarle: i due numeri
// non possono divergere
function splitReminders(schedules: ReminderSchedule[]) {
  const sendable: ResolvedReminder[] = []
  const leftOut: {
    scheduleId: string
    athlete: PlanPerson
    reason: LeftOutReason
    message: string
  }[] = []
  const everyone: PlanPerson[] = []

  for (const s of schedules) {
    const athlete = s.courseEnrollment?.athlete ?? s.athlete
    if (!athlete) continue // stage, saggio, costumi: fuori dai solleciti
    everyone.push(athlete)

    const target = resolveReminderTarget(s, athlete)
    if (!target.ok) {
      leftOut.push({
        scheduleId: s.id,
        athlete,
        reason: target.reason,
        message: target.message,
      })
      continue
    }

    sendable.push({
      scheduleId: s.id,
      athleteId: athlete.id,
      athleteName: `${athlete.firstName} ${athlete.lastName}`,
      parentId: target.recipient.parentId,
      recipientEmail: target.recipient.email,
      recipientName: target.recipient.name,
      periodo: reminderPeriod(s),
      amountCents: s.amountCents,
      dueDate: s.dueDate,
      courseName: s.courseEnrollment?.course.name ?? "",
      feeTypeLabel: FEE_TYPE_LABELS[s.feeType] ?? "",
    })
  }

  return { sendable, leftOut, leftOutText: leftOutLabel(leftOut, everyone) }
}

export type ReminderPlan = {
  // Una per famiglia: quante ne partono davvero
  emails: number
  leftOut: string | null
  // La rata da mostrare in anteprima: la prima che parte
  previewScheduleId: string | null
}

/** Prima di un sollecito di gruppo: quante email partono, e chi resta fuori */
export async function planReminderBatch(
  scheduleIds: string[],
): Promise<{ ok: true; plan: ReminderPlan } | { ok: false; error: string }> {
  await requireAdmin()

  const ids = uuidSchema.array().safeParse(scheduleIds)
  if (!ids.success) return { ok: false, error: "Scadenze non valide" }

  const { sendable, leftOutText } = splitReminders(
    await findReminderSchedules(ids.data),
  )
  return {
    ok: true,
    plan: {
      emails: groupByPayer(sendable).length,
      leftOut: leftOutText,
      previewScheduleId: sendable[0]?.scheduleId ?? null,
    },
  }
}

export async function sendReminderBatch(
  scheduleIds: string[],
  templateSlug: string,
): Promise<SendReminderBatchResponse> {
  const admin = await requireAdmin()

  if (scheduleIds.length === 0) {
    return {
      results: [],
      summary: { sent: 0, failed: 0, skipped: 0 },
      emails: { sent: 0, failed: 0 },
      failedNames: null,
      leftOut: null,
    }
  }

  // Un messaggio per famiglia: le rate si raggruppano per destinatario, e
  // l'email elenca i mesi. Prima partiva un'email per rata, e una famiglia
  // con due figlie e due mesi ne riceveva quattro in mezzo secondo.
  type SendableGroup = {
    items: ResolvedReminder[]
    recipientEmail: string
    recipientName: string
    parentId: string | null
    subject: string
    html: string
    text: string | null
  }

  const {
    sendable: resolvedItems,
    leftOut,
    leftOutText,
  } = splitReminders(await findReminderSchedules(scheduleIds))

  const results: SendReminderResult[] = leftOut.map((entry) => ({
    scheduleId: entry.scheduleId,
    recipientEmail: "",
    recipientName: `${entry.athlete.firstName} ${entry.athlete.lastName}`,
    status: "SKIPPED",
    error: entry.message,
  }))
  const emails = { sent: 0, failed: 0 }
  const failedFamilies: string[] = []

  const sendable: SendableGroup[] = []

  for (const group of groupByPayer(resolvedItems)) {
    const items = group.items
    const first = items[0]
    const totalCents = items.reduce((sum, i) => sum + i.amountCents, 0)
    // La più vicina: è quella che rende urgente il messaggio
    const earliest = items.reduce((min, i) =>
      i.dueDate.getTime() < min.dueDate.getTime() ? i : min,
    )
    const periodi = [...new Set(items.map((i) => i.periodo))]
    const allieve = [...new Set(items.map((i) => i.athleteName))]

    const vars = {
      genitore_nome: first.recipientName,
      allieva_nome: formatList(allieve),
      // Con una rata sola è esattamente quello che usciva prima
      importo: formatEuro(totalCents),
      data_scadenza: DATE_IT.format(earliest.dueDate),
      mese: formatList(periodi),
      corso_nome: first.courseName,
      tipo_quota: first.feeTypeLabel,
      // Variabile nuova: i modelli che non la usano restano come sono
      elenco_rate: items
        .map(
          (i) =>
            `${i.athleteName} — ${i.periodo}: ${formatEuro(i.amountCents)}`,
        )
        .join("; "),
    }

    try {
      const rendered = await renderTemplate(templateSlug, vars)
      sendable.push({
        items,
        recipientEmail: first.recipientEmail,
        recipientName: first.recipientName,
        parentId: group.parentId,
        subject: rendered.subject,
        html: rendered.bodyHtml,
        text: rendered.bodyText,
      })
    } catch (err) {
      logError("[scadenze] testo del sollecito", err, { templateSlug })
      emails.failed += 1
      failedFamilies.push(first.recipientName)
      for (const item of items) {
        results.push({
          scheduleId: item.scheduleId,
          recipientEmail: item.recipientEmail,
          recipientName: item.recipientName,
          status: "FAILED",
          error:
            "Il testo dell'email non si è potuto comporre: controllalo in Testi delle email",
        })
      }
    }
  }

  let transportError: string | undefined
  if (sendable.length > 0) {
    const batchItems: BatchItem[] = sendable.map((group) => ({
      to: group.recipientEmail,
      subject: group.subject,
      html: group.html,
      text: group.text ?? undefined,
    }))

    const batchResponse = await sendBatch(batchItems)
    transportError =
      batchResponse.transportError && sendFailureReason(batchResponse.transportError)

    // Una riga di log per rata, anche quando l'email è una sola: così la
    // storia dei solleciti resta giusta su ogni scadenza. Le righe della
    // stessa email condividono il providerId.
    const logPayload = sendable.flatMap((group, idx) => {
      const outcome = batchResponse.results[idx]
      const ok = outcome?.success === true
      if (ok) emails.sent += 1
      else {
        emails.failed += 1
        failedFamilies.push(group.recipientName)
      }

      return group.items.map((item) => {
        results.push({
          scheduleId: item.scheduleId,
          recipientEmail: group.recipientEmail,
          recipientName: group.recipientName,
          status: ok ? "SENT" : "FAILED",
          providerId: ok ? outcome.providerId : undefined,
          error: ok ? undefined : sendFailureReason(outcome?.error),
        })

        return {
          sentBy: admin.userId,
          recipientEmail: group.recipientEmail,
          recipientName: group.recipientName,
          templateSlug,
          subject: group.subject,
          bodyHtml: group.html,
          bodyText: group.text,
          athleteId: item.athleteId,
          parentId: group.parentId,
          paymentScheduleId: item.scheduleId,
          status: ok ? EmailStatus.SENT : EmailStatus.FAILED,
          providerId: ok ? outcome.providerId : null,
          errorMessage: ok ? null : outcome?.error ?? "Errore invio",
          triggeredBy: EmailTrigger.ADMIN_MANUAL,
          milestoneKey: null,
        }
      })
    })

    if (logPayload.length > 0) {
      await prisma.emailLog.createMany({ data: logPayload })
    }
  }

  const summary = results.reduce(
    (acc, r) => {
      if (r.status === "SENT") acc.sent += 1
      else if (r.status === "FAILED") acc.failed += 1
      else acc.skipped += 1
      return acc
    },
    { sent: 0, failed: 0, skipped: 0 },
  )

  revalidatePath("/admin/scadenze")
  revalidatePath("/admin/dashboard")

  return {
    results,
    summary,
    emails,
    failedNames: failedFamilies.length > 0 ? formatList(failedFamilies) : null,
    leftOut: leftOutText,
    transportError,
  }
}
