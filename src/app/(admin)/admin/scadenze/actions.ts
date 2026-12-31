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
import { getActiveTemplate } from "@/lib/resend/render-template"
import { emailQuotaBlock } from "@/lib/resend/send-quota"
import { sendBatch, type BatchItem } from "@/lib/resend/send-batch"
import { groupByPayer, payerKey } from "@/lib/scadenze/payer-grouping"
import {
  formatList,
  leftOutLabel,
  resolveReminderTarget,
  type LeftOutReason,
  type PlanPerson,
} from "@/lib/scadenze/reminder-plan"
import {
  composeReminder,
  type ReminderRate,
  type ReminderTemplateText,
} from "@/lib/scadenze/reminder-message"
import {
  REMINDER_CHANNEL_LABEL,
  summarizeReminders,
  type ReminderChannel,
  type ReminderSummary,
} from "@/lib/scadenze/reminder-trace"
import {
  loadReminderSummaries,
  loadReminderTraces,
} from "@/lib/scadenze/reminder-traces"
import { reminderBlock, reminderBlocker } from "@/lib/scadenze/still-due"
import { FEE_TYPE_LABELS } from "@/lib/schemas/payment"
import { uuidSchema } from "@/lib/schemas/common"
import { todayDateOnly } from "@/lib/utils/date-only"
import { formatDateShort, formatEuro, formatMeseIt } from "@/lib/utils/format"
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
  // Minuscolo: sta dentro una frase, «il contributo di novembre 2026»
  return formatMeseIt(schedule.dueDate).toLowerCase()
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

  // Email partite e chat di WhatsApp aperte, come nell'elenco
  const traces = await loadReminderTraces(schedules.map((s) => s.id))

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
    "Canale",
    "Solleciti email",
    "Solleciti WhatsApp",
  ]

  const rows = schedules.flatMap((s) => {
    const athlete = s.courseEnrollment?.athlete ?? s.athlete
    if (!athlete) return []

    // Chi riceve il sollecito, con il nome anche quando manca l'email
    const contact = resolveCommunicationContact(athlete)
    const own = traces.get(s.id) ?? []
    const { last } = summarizeReminders(own)
    const count = (channel: ReminderChannel) =>
      String(own.filter((t) => t.channel === channel).length)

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
        contact?.name ?? "—",
        contact?.email ?? "",
        contact?.phone ?? "",
        s.courseEnrollment?.course.name ?? s.notes ?? "—",
        formatEuro(s.amountCents),
        DATE_IT.format(s.dueDate),
        String(giorniRitardo),
        last ? formatDateShort(last.at) : "",
        last ? REMINDER_CHANNEL_LABEL[last.channel] : "",
        count("EMAIL"),
        count("WHATSAPP"),
      ],
    ]
  })

  return { headers, rows }
}

export type ReminderTemplateOption = ReminderTemplateText & {
  slug: string
  name: string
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
      bodyHtml: true,
      bodyText: true,
      category: true,
    },
  })

  return templates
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
  // Limite di invii: non è partito niente, neanche in parte
  quotaError?: string
  transportError?: string
}

// L'id a parità di data: l'elenco in anteprima e quello inviato hanno lo
// stesso ordine
const SCHEDULE_ORDER = [
  { dueDate: "asc" },
  { id: "asc" },
] satisfies Prisma.PaymentScheduleOrderByWithRelationInput[]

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
    orderBy: SCHEDULE_ORDER,
    include: SCHEDULE_INCLUDE,
  })
}

type ReminderAthlete = Prisma.AthleteGetPayload<{
  select: typeof SCHEDULE_ATHLETE_SELECT
}>

type ResolvedReminder = ReminderRate & {
  parentId: string | null
  recipientEmail: string
  recipientName: string
}

function toRate(s: ReminderSchedule, athlete: ReminderAthlete): ReminderRate {
  return {
    scheduleId: s.id,
    athleteId: athlete.id,
    athleteName: `${athlete.firstName} ${athlete.lastName}`,
    periodo: reminderPeriod(s),
    amountCents: s.amountCents,
    dueDate: s.dueDate,
    courseName: s.courseEnrollment?.course.name ?? "",
    feeTypeLabel: FEE_TYPE_LABELS[s.feeType] ?? "",
  }
}

const athleteOf = (s: ReminderSchedule): ReminderAthlete | null =>
  s.courseEnrollment?.athlete ?? s.athlete

// La famiglia di una rata, con la regola di recipient.ts: chi riceve
function familyKey(athlete: ReminderAthlete): string {
  return payerKey({
    scheduleId: "",
    parentId: resolveCommunicationContact(athlete)?.parentId ?? null,
    athleteId: athlete.id,
  })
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
    const athlete = athleteOf(s)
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
      ...toRate(s, athlete),
      parentId: target.recipient.parentId,
      recipientEmail: target.recipient.email,
      recipientName: target.recipient.name,
    })
  }

  return { sendable, leftOut, leftOutText: leftOutLabel(leftOut, everyone) }
}

/**
 * Tutte le rate in ritardo delle famiglie date, rilette adesso. «Famiglia» è
 * chi riceve: una figlia per cui paga l'altro genitore resta fuori.
 */
async function findOverdueOf(
  athletes: ReminderAthlete[],
): Promise<ReminderSchedule[]> {
  const keys = new Set(athletes.map(familyKey))
  const parentIds = athletes.flatMap((a) =>
    a.parentRelations.map((r) => r.parent.id),
  )
  const athlete: Prisma.AthleteWhereInput = {
    OR: [
      { id: { in: athletes.map((a) => a.id) } },
      { parentRelations: { some: { parentId: { in: parentIds } } } },
    ],
  }
  const rows = await prisma.paymentSchedule.findMany({
    where: withActiveCourseOrAssociationScheduleFilter({
      status: { in: [ScheduleStatus.DUE, ScheduleStatus.OVERDUE] },
      dueDate: { lt: todayDateOnly() },
      OR: [{ courseEnrollment: { athlete } }, { athlete }],
    }),
    orderBy: SCHEDULE_ORDER,
    include: SCHEDULE_INCLUDE,
  })
  return rows.filter((s) => {
    const owner = athleteOf(s)
    return owner && !reminderBlock(s) && keys.has(familyKey(owner))
  })
}

export type FamilyRate = ReminderRate & { reminders: ReminderSummary }

export type ReminderFamily = {
  recipientName: string
  recipientEmail: string | null
  // Serve a comporre il link di WhatsApp: il messaggio lo manda Giuseppina
  recipientPhone: string | null
  // Perché l'email non può partire, se non può
  warning?: string
  rates: FamilyRate[]
}

// FAMILY: tutte le rate in ritardo già spuntate. GIVEN: solo quelle scelte
export type ReminderPreselect = "FAMILY" | "GIVEN"

export type ReminderSetup =
  | {
      kind: "FAMILY"
      family: ReminderFamily
      checkedIds: string[]
      // Rate scelte che nel frattempo non si sollecitano più
      leftOut: string | null
    }
  | {
      kind: "GROUP"
      // Una per famiglia: quante ne partono davvero
      emails: number
      leftOut: string | null
      // Famiglie che hanno altre rate in ritardo, non scelte
      notChosen: string | null
      // La prima che riceve, con le rate che le arrivano
      family: ReminderFamily | null
    }

async function toFamily(
  athlete: ReminderAthlete,
  rates: ReminderRate[],
): Promise<ReminderFamily> {
  // Genitore, oppure l'allieva se è maggiorenne e non ne ha: mai i recapiti
  // di una minorenne
  const contact = resolveCommunicationContact(athlete)
  // Lo stesso controllo dell'invio: l'avviso dice quello che succederà
  const resolved = resolveCommunicationRecipient(athlete)
  const reminders = await loadReminderSummaries(rates.map((r) => r.scheduleId))
  return {
    recipientName: contact?.name ?? `${athlete.firstName} ${athlete.lastName}`,
    recipientEmail: contact?.email ?? null,
    recipientPhone: contact?.phone ?? null,
    warning: resolved.ok
      ? undefined
      : `${resolved.message}. L'email non partirà.`,
    rates: rates.map((r) => ({ ...r, reminders: reminders[r.scheduleId] })),
  }
}

const ratesOf = (schedules: ReminderSchedule[]): ReminderRate[] =>
  schedules.flatMap((s) => {
    const athlete = athleteOf(s)
    return athlete ? [toRate(s, athlete)] : []
  })

/**
 * Cosa si sollecita, riletto dal database: una famiglia con le sue rate da
 * spuntare, oppure un gruppo di famiglie da avvisare per email.
 *
 * Il motivo di un rifiuto torna come dato e non come eccezione: in produzione
 * Next nasconde il testo degli errori lanciati dalle server action.
 */
export async function loadReminder(
  scheduleIds: string[],
  preselect: ReminderPreselect,
): Promise<{ ok: true; setup: ReminderSetup } | { ok: false; error: string }> {
  await requireAdmin()

  const ids = uuidSchema.array().min(1).safeParse(scheduleIds)
  if (!ids.success) return { ok: false, error: "Scadenze non valide" }

  const selected = await findReminderSchedules(ids.data)
  if (selected.length === 0) return { ok: false, error: "Scadenza non trovata" }

  // La pagina può essere vecchia: lo stato vale quello di adesso
  const open = selected.filter((s) => !reminderBlock(s))
  const people = open.flatMap((s) => athleteOf(s) ?? [])
  if (people.length === 0) {
    return {
      ok: false,
      error: reminderBlocker(selected[0]) ?? "Scadenza non collegata a un'allieva",
    }
  }

  const overdue = await findOverdueOf(people)

  if (new Set(people.map(familyKey)).size === 1) {
    const rates = ratesOf(overdue)
    const chosen = new Set(open.map((s) => s.id))
    return {
      ok: true,
      setup: {
        kind: "FAMILY",
        family: await toFamily(people[0], rates),
        checkedIds: rates
          .map((r) => r.scheduleId)
          .filter((id) => preselect === "FAMILY" || chosen.has(id)),
        leftOut: splitReminders(selected.filter((s) => reminderBlock(s)))
          .leftOutText,
      },
    }
  }

  const { sendable, leftOutText } = splitReminders(selected)
  const groups = groupByPayer(sendable)
  const chosen = new Set(ids.data)
  const notChosen = groups.flatMap((group) => {
    const count = overdue.filter((s) => {
      const athlete = athleteOf(s)
      return athlete && !chosen.has(s.id) && familyKey(athlete) === group.key
    }).length
    return count > 0
      ? [`${group.items[0].recipientName} (${count === 1 ? "1 rata" : `${count} rate`})`]
      : []
  })
  const first = groups[0]
  const firstIds = new Set(first?.items.map((i) => i.scheduleId))
  const firstRows = selected.filter((s) => firstIds.has(s.id))
  const firstAthlete = firstRows[0] ? athleteOf(firstRows[0]) : null
  return {
    ok: true,
    setup: {
      kind: "GROUP",
      emails: groups.length,
      leftOut: leftOutText,
      notChosen: notChosen.length > 0 ? formatList(notChosen) : null,
      family: firstAthlete
        ? await toFamily(firstAthlete, ratesOf(firstRows))
        : null,
    },
  }
}

/**
 * Sollecito aperto su WhatsApp, una traccia per ogni rata del messaggio.
 *
 * Non invia niente: registra che la chat è stata aperta dal gestionale con il
 * messaggio già scritto. Che poi il messaggio sia partito non lo sappiamo —
 * wa.me apre WhatsApp e lì il gestionale non vede più niente — ed è lo stesso
 * motivo per cui la ricevuta condivisa si traccia così (RECEIPT_SHARED).
 *
 * Se nel frattempo anche una sola rata non si sollecita più, il messaggio è
 * sbagliato: non registra niente e torna il motivo da mostrare.
 */
export async function recordWhatsappReminder(
  scheduleIds: string[],
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { userId } = await requireAdmin()

  const ids = uuidSchema.array().min(1).safeParse(scheduleIds)
  if (!ids.success) return { ok: false, error: "Scadenza non valida." }

  const schedules = await findReminderSchedules(ids.data)
  if (schedules.length !== new Set(ids.data).size) {
    return { ok: false, error: "Una delle rate non c'è più." }
  }

  const blocked = schedules.filter((s) => reminderBlock(s))
  if (blocked.length > 0) {
    if (schedules.length === 1) {
      return { ok: false, error: reminderBlocker(blocked[0]) ?? "" }
    }
    const names = ratesOf(blocked).map((r) => `${r.periodo} di ${r.athleteName}`)
    return {
      ok: false,
      error: `Nel frattempo ${formatList(names)} ${names.length === 1 ? "non è più" : "non sono più"} da sollecitare.`,
    }
  }

  const people = schedules.flatMap((s) => athleteOf(s) ?? [])
  if (new Set(people.map(familyKey)).size !== 1) {
    return { ok: false, error: "Le rate non sono della stessa famiglia." }
  }
  const contact = resolveCommunicationContact(people[0])
  if (!contact?.phone) {
    return { ok: false, error: "Nessun telefono a cui scrivere." }
  }

  await prisma.auditLog.createMany({
    data: ratesOf(schedules).map((rate) => ({
      userId,
      action: AuditAction.REMINDER_WHATSAPP_OPENED,
      entityType: "PaymentSchedule",
      entityId: rate.scheduleId,
      changes: {
        // La stessa azione traccia anche le richieste del certificato: le
        // distingue l'ambito (le righe vecchie, senza, sono contributi)
        ambito: REQUEST_SCOPE_CONTRIBUTION,
        athleteId: rate.athleteId,
        // Il nome di chi si è scelto di contattare, non il numero: a cosa è
        // servito si capisce, i dati di contatto restano in anagrafica
        destinatario: contact.name,
        periodo: rate.periodo,
      },
    })),
  })

  revalidateReminded(people.map((p) => p.id))
  return { ok: true }
}

// Il sollecito si legge in Scadenze e nella scheda di ogni allieva
function revalidateReminded(athleteIds: string[]) {
  revalidatePath("/admin/scadenze")
  revalidatePath("/admin/dashboard")
  for (const id of new Set(athleteIds)) revalidatePath(`/admin/athletes/${id}`)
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
  let template: ReminderTemplateText | null = null

  const groups = groupByPayer(resolvedItems)
  const quotaError = await emailQuotaBlock(groups.length)
  if (quotaError) {
    return {
      results: [],
      summary: { sent: 0, failed: 0, skipped: 0 },
      emails,
      failedNames: null,
      leftOut: null,
      quotaError,
    }
  }

  for (const group of groups) {
    const items = group.items
    const first = items[0]

    try {
      template ??= await getActiveTemplate(templateSlug)
      const message = composeReminder(template, first.recipientName, items)
      sendable.push({
        items,
        recipientEmail: first.recipientEmail,
        recipientName: first.recipientName,
        parentId: group.parentId,
        subject: message.subject,
        html: message.bodyHtml,
        text: message.bodyText,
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

  revalidateReminded(resolvedItems.map((i) => i.athleteId))

  return {
    results,
    summary,
    emails,
    failedNames: failedFamilies.length > 0 ? formatList(failedFamilies) : null,
    leftOut: leftOutText,
    transportError,
  }
}
