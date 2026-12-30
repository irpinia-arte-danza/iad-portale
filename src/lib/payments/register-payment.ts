import "server-only"

import {
  AuditAction,
  FeeType,
  PaymentStatus,
  ScheduleStatus,
  type Prisma,
} from "@prisma/client"

import { associationFeeDescription } from "@/lib/fees/association-fee"
import { fiscalYearForDate } from "@/lib/fiscal-years"
import { prisma } from "@/lib/prisma"
import { cancelReceiptForPayment } from "@/lib/receipts/issue-receipt"
import { feeTypeToReceiptCategory } from "@/lib/receipts/numbering"
import type { PaymentCreateValues } from "@/lib/schemas/payment"
import { toDateOnly } from "@/lib/utils/date-only"
import { emptyToNull } from "@/lib/utils/empty-to-null"
import { formatDateShort, formatEuro } from "@/lib/utils/format"
import { listName } from "@/lib/utils/person-name"

import {
  amountDifferences,
  eurToCents,
  planCollection,
  rowDirection,
} from "./collection-plan"
import { lockPayment } from "./lock-payment"
import { isSamePayment } from "./payment-replay"
import {
  SCHEDULE_LINE_SELECT,
  athleteIdOfSchedule,
  compareScheduleLines,
  describeScheduleAdmin,
  scheduleReferenceCents,
  type ScheduleLine,
} from "./schedule-lines"

// ─────────────────────────────────────────────────────────────────────────
// Registrazione e storno dei pagamenti (senza controllo di ruolo: lo fanno
// le server action che chiamano queste funzioni).
//
// Regole:
// - un pagamento = una consegna di denaro = una ricevuta, anche su più
//   scadenze, tutte della stessa allieva
// - scadenze chiuse tutte nella stessa transazione o nessuna
// - una scadenza pagata da un altro pagamento fa fallire tutto; una
//   segnata come non dovuta nel frattempo viene esclusa con avviso
// - importo per scadenza (collection-plan.ts): una quota incassata per meno
//   del suo importo vale quanto incassato, la scadenza si allinea e risulta
//   pagata senza residuo; con più scadenze il totale è la somma delle righe
//   (righe della ricevuta e ripartizione per tipo quota tornano al centesimo)
// - importo incassato diverso da quello della scadenza → audit del pagamento
// - la chiave di idempotenza del modulo si salva con il pagamento: lo stesso
//   invio ripetuto risponde con il pagamento già salvato (§17.58)
// - quote saggio e costumi hanno numerazione ricevute separata: non si uniscono
//   alle quote ordinarie né tra loro
// ─────────────────────────────────────────────────────────────────────────

export type RegisterPaymentResult =
  | { ok: true; paymentId: string; warnings: string[] }
  // existingPaymentId: la stessa chiave ha già salvato un pagamento con dati
  // diversi
  | { ok: false; error: string; existingPaymentId?: string }

// Scadenza pagata o segnata come non dovuta da un'altra operazione durante la
// transazione
class ScheduleChangedError extends Error {}

const OPEN_STATUSES: ScheduleStatus[] = [ScheduleStatus.DUE, ScheduleStatus.OVERDUE]

function isOpen(s: ScheduleLine): boolean {
  return OPEN_STATUSES.includes(s.status) && s.paymentId === null
}

function rowAmountsCents(
  amounts: Record<string, number> | undefined,
): Record<string, number> | undefined {
  if (!amounts) return undefined
  return Object.fromEntries(
    Object.entries(amounts).map(([id, eur]) => [id, eurToCents(eur)]),
  )
}

function firstDayOfMonthUTC(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1))
}

function lastDayOfMonthUTC(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0))
}

function exclusionWarning(schedule: ScheduleLine): string {
  return `«${describeScheduleAdmin(schedule)}» esclusa: risulta non dovuta`
}

// L'esito di un tentativo precedente con la stessa chiave; null se nessuno è
// arrivato in fondo
async function previousAttempt(
  values: PaymentCreateValues,
): Promise<RegisterPaymentResult | null> {
  const saved = await prisma.payment.findUnique({
    where: { idempotencyKey: values.idempotencyKey },
    select: {
      id: true,
      athleteId: true,
      parentId: true,
      feeType: true,
      method: true,
      status: true,
      amountCents: true,
      paymentDate: true,
      notes: true,
      deletedAt: true,
      athlete: { select: { firstName: true, lastName: true } },
      paymentSchedules: { select: { id: true, amountCents: true } },
    },
  })
  if (!saved) return null

  const what = `il pagamento di ${formatEuro(saved.amountCents)} per ${listName(saved.athlete)} del ${formatDateShort(saved.paymentDate)}`
  const again =
    "Per registrarne un altro chiudi questa finestra e riaprila."
  if (saved.deletedAt) {
    return {
      ok: false,
      error: `Non ho registrato niente: ${what} era già arrivato al primo tentativo e poi è stato eliminato. ${again}`,
    }
  }
  if (saved.status === PaymentStatus.REVERSED) {
    return {
      ok: false,
      error: `Non ho registrato niente: ${what} era già arrivato al primo tentativo e poi è stato stornato. ${again}`,
      existingPaymentId: saved.id,
    }
  }

  const savedIds = new Set(saved.paymentSchedules.map((s) => s.id))
  const missingIds = values.paymentScheduleIds.filter((id) => !savedIds.has(id))
  const waived =
    missingIds.length > 0
      ? await prisma.paymentSchedule.findMany({
          where: { id: { in: missingIds }, status: ScheduleStatus.WAIVED },
          select: SCHEDULE_LINE_SELECT,
        })
      : []
  if (!isSamePayment(saved, values, new Set(waived.map((s) => s.id)))) {
    return {
      ok: false,
      error: `Non ho registrato niente: ${what} c'è già, è arrivato al primo tentativo con dati diversi da quelli scritti ora. ${again}`,
      existingPaymentId: saved.id,
    }
  }

  // Gli avvisi del primo tentativo non li ha letti nessuno
  const warnings = waived.map(exclusionWarning)
  const inputCents = eurToCents(values.amountEur)
  if (saved.amountCents !== inputCents) {
    warnings.push(amountWarning(saved.amountCents, inputCents))
  }
  return { ok: true, paymentId: saved.id, warnings }
}

function amountWarning(amountCents: number, inputCents: number): string {
  return `Importo registrato ${formatEuro(amountCents)} invece di ${formatEuro(inputCents)}`
}

// Il controllo sulla chiave si ripete dopo ogni esito negativo: con due invii
// insieme il secondo può trovare le scadenze già pagate dal primo, oppure
// fermarsi sull'indice unico. In tutti e due i casi il pagamento c'è, ed è
// quello che stava registrando.
export async function registerPaymentCore(
  values: PaymentCreateValues,
  actor: { userId: string },
): Promise<RegisterPaymentResult> {
  const earlier = await previousAttempt(values)
  if (earlier) return earlier

  try {
    const result = await createPayment(values, actor)
    if (result.ok) return result
    return (await previousAttempt(values)) ?? result
  } catch (error) {
    const concurrent = await previousAttempt(values)
    if (concurrent) return concurrent
    throw error
  }
}

async function createPayment(
  values: PaymentCreateValues,
  actor: { userId: string },
): Promise<RegisterPaymentResult> {
  const [currentAY, athlete] = await Promise.all([
    prisma.academicYear.findFirst({
      where: { isCurrent: true },
      select: { id: true, label: true },
    }),
    prisma.athlete.findUnique({
      where: { id: values.athleteId, deletedAt: null },
      select: { id: true },
    }),
  ])
  if (!currentAY) {
    return { ok: false, error: "Nessun anno accademico corrente configurato" }
  }
  if (!athlete) return { ok: false, error: "Allieva non trovata" }

  const parentId = emptyToNull(values.parentId)
  if (parentId) {
    const relation = await prisma.athleteParent.findFirst({
      where: { athleteId: athlete.id, parentId, parent: { deletedAt: null } },
      select: { id: true },
    })
    if (!relation) {
      return { ok: false, error: "Pagamento non valido per questa allieva" }
    }
  }

  let scheduleIds = [...new Set(values.paymentScheduleIds)]

  // Quota associativa registrata senza spuntare la scadenza: se quella
  // dell'anno esiste la chiude; se non esiste (allieva non ancora iscritta)
  // il pagamento resta libero e viene abbinato alla prima iscrizione.
  if (scheduleIds.length === 0 && values.feeType === FeeType.ASSOCIATION) {
    const association = await prisma.paymentSchedule.findFirst({
      where: {
        athleteId: athlete.id,
        academicYearId: currentAY.id,
        feeType: FeeType.ASSOCIATION,
        // Un contributo annullato non si chiude: per quell'anno non esiste
        deletedAt: null,
      },
      select: { id: true, status: true },
    })
    const label = associationFeeDescription(currentAY.label)
    if (association?.status === ScheduleStatus.PAID) {
      return { ok: false, error: `${label} già pagata per questa allieva` }
    }
    if (association?.status === ScheduleStatus.WAIVED) {
      return {
        ok: false,
        error: `${label} segnata come non dovuta per questa allieva: ripristinala come dovuta dalla scheda allieva prima di registrare il pagamento`,
      }
    }
    if (association) scheduleIds = [association.id]
  }

  const selected =
    scheduleIds.length > 0
      ? await prisma.paymentSchedule.findMany({
          // deletedAt: null — una rata annullata mentre il form era aperto non
          // si può pagare: il conteggio sotto se ne accorge e chiede di
          // ricaricare la pagina
          where: { id: { in: scheduleIds }, deletedAt: null },
          select: SCHEDULE_LINE_SELECT,
        })
      : []

  if (selected.length !== scheduleIds.length) {
    return {
      ok: false,
      error: "Una delle scadenze selezionate non esiste più: ricarica la pagina",
    }
  }
  if (selected.some((s) => athleteIdOfSchedule(s) !== athlete.id)) {
    return {
      ok: false,
      error: "Le scadenze selezionate devono essere tutte dell'allieva del pagamento",
    }
  }

  const alreadyPaid = selected.find(
    (s) => s.status === ScheduleStatus.PAID || s.paymentId !== null,
  )
  if (alreadyPaid) {
    return {
      ok: false,
      error: `«${describeScheduleAdmin(alreadyPaid)}» risulta già pagata: nessun pagamento registrato. Ricarica la pagina e controlla le scadenze.`,
    }
  }

  const waived = selected.filter((s) => s.status === ScheduleStatus.WAIVED)
  const open = selected.filter(isOpen).sort(compareScheduleLines)
  if (selected.length > 0 && open.length === 0) {
    return {
      ok: false,
      error: "Le scadenze selezionate risultano non dovute: nessun pagamento registrato",
    }
  }

  if (open.some((s) => s.showcaseParticipation && !s.showcaseParticipation.confirmed)) {
    return {
      ok: false,
      error: "Partecipazione saggio non confermata: conferma prima il piano",
    }
  }

  const categories = new Set(open.map((s) => feeTypeToReceiptCategory(s.feeType)))
  if (categories.size > 1) {
    return {
      ok: false,
      error:
        "I contributi saggio e costumi hanno una numerazione ricevute separata: registrali in un pagamento a parte",
    }
  }

  const warnings = waived.map(exclusionWarning)

  // Importo per scadenza: con una scadenza è l'importo del pagamento, con più
  // scadenze quello di ogni riga. Quelle segnate come non dovute nel frattempo
  // escono dal totale.
  const inputCents = eurToCents(values.amountEur)
  const plan = planCollection({
    schedules: selected.map((s) => ({
      id: s.id,
      amountCents: s.amountCents,
      description: describeScheduleAdmin(s),
      // Il tetto dell'incasso: la quota del corso dove esiste, così una
      // mensile rimasta bassa si riporta a posto incassandola
      referenceAmountCents: scheduleReferenceCents(s),
    })),
    totalCents: inputCents,
    rowCents: rowAmountsCents(values.scheduleAmountsEur),
  })
  if (!plan.ok) return { ok: false, error: plan.error }

  const openIds = new Set(open.map((s) => s.id))
  const openRows = plan.rows.filter((r) => openIds.has(r.scheduleId))
  const amountCents =
    selected.length === 0
      ? inputCents
      : openRows.reduce((sum, r) => sum + r.collectedCents, 0)
  if (amountCents !== inputCents) {
    warnings.push(amountWarning(amountCents, inputCents))
  }
  // La scadenza vale quanto incassato, nei due versi
  const alignments = openRows.filter((r) => r.alignedCents !== r.dueCents)
  const differences = amountDifferences(openRows)
  // Righe riportate su: non sono un incasso ridotto ma una correzione, e
  // finiscono nell'audit come quelle fatte a mano da "Modifica importo"
  const raised = openRows.filter((r) => rowDirection(r) === "raised")

  const feeType = open[0]?.feeType ?? values.feeType
  const enrollmentIds = [
    ...new Set(open.flatMap((s) => (s.courseEnrollmentId ? [s.courseEnrollmentId] : []))),
  ]
  const monthlyDueDates = open
    .filter((s) => s.feeType === FeeType.MONTHLY || s.feeType === FeeType.TRIMESTER)
    .map((s) => new Date(s.dueDate).getTime())
  const stageEnrollmentIds = open.flatMap((s) =>
    s.stageEnrollmentId ? [s.stageEnrollmentId] : [],
  )
  const costumeAssignmentIds = open.flatMap((s) =>
    s.costumeAssignmentId ? [s.costumeAssignmentId] : [],
  )

  try {
    // Anno fiscale dalla data del pagamento, non l'anno "corrente": un
    // pagamento del 28/12 registrato il 3/1 resta nell'anno precedente
    const paymentDate = toDateOnly(values.paymentDate)
    const fiscalYear = await fiscalYearForDate(paymentDate)

    const payment = await prisma.$transaction(async (tx) => {
      const created = await tx.payment.create({
        data: {
          athleteId: athlete.id,
          parentId,
          courseEnrollmentId: enrollmentIds.length === 1 ? enrollmentIds[0] : null,
          academicYearId: currentAY.id,
          fiscalYearId: fiscalYear.id,
          feeType,
          amountCents,
          method: values.method,
          status: PaymentStatus.PAID,
          paymentDate,
          periodStart:
            monthlyDueDates.length > 0
              ? firstDayOfMonthUTC(new Date(Math.min(...monthlyDueDates)))
              : null,
          periodEnd:
            monthlyDueDates.length > 0
              ? lastDayOfMonthUTC(new Date(Math.max(...monthlyDueDates)))
              : null,
          notes: emptyToNull(values.notes),
          idempotencyKey: values.idempotencyKey,
        },
        select: { id: true },
      })

      if (open.length > 0) {
        const closed = await tx.paymentSchedule.updateMany({
          where: {
            id: { in: open.map((s) => s.id) },
            status: { in: OPEN_STATUSES },
            paymentId: null,
            deletedAt: null,
          },
          data: { paymentId: created.id, status: ScheduleStatus.PAID },
        })
        if (closed.count !== open.length) throw new ScheduleChangedError()
      }

      for (const row of alignments) {
        const aligned = await tx.paymentSchedule.updateMany({
          where: { id: row.scheduleId, paymentId: created.id },
          data: { amountCents: row.alignedCents },
        })
        if (aligned.count !== 1) throw new ScheduleChangedError()
      }

      // Serve a capire dopo mesi perché quella quota era diversa
      if (differences.length > 0) {
        await tx.auditLog.create({
          data: {
            userId: actor.userId,
            action: AuditAction.CREATE,
            entityType: "Payment",
            entityId: created.id,
            changes: {
              amountDifferences: differences.map((r) => ({
                scheduleId: r.scheduleId,
                schedule: r.description,
                dueCents: r.dueCents,
                collectedCents: r.collectedCents,
                scheduleAmountAfterCents: r.alignedCents,
                direction: rowDirection(r),
              })),
              notes: emptyToNull(values.notes),
            },
          },
        })
      }

      // Una riga per ogni scadenza riportata alla quota: si trova dove si
      // trovano le correzioni fatte a mano, cercando per id della scadenza
      for (const row of raised) {
        await tx.auditLog.create({
          data: {
            userId: actor.userId,
            action: AuditAction.SCHEDULE_AMOUNT_UPDATE,
            entityType: "PaymentSchedule",
            entityId: row.scheduleId,
            changes: {
              athleteId: athlete.id,
              paymentId: created.id,
              amountCentsBefore: row.dueCents,
              amountCentsAfter: row.alignedCents,
              reason: "Riportata alla quota del corso all'incasso",
            },
          },
        })
      }

      if (stageEnrollmentIds.length > 0) {
        const marked = await tx.stageEnrollment.updateMany({
          where: { id: { in: stageEnrollmentIds }, paid: false },
          data: { paid: true, paymentId: created.id },
        })
        if (marked.count !== stageEnrollmentIds.length) {
          throw new ScheduleChangedError()
        }
      }

      if (costumeAssignmentIds.length > 0) {
        const marked = await tx.costumeAssignment.updateMany({
          where: { id: { in: costumeAssignmentIds }, paid: false },
          data: { paid: true, paymentId: created.id },
        })
        if (marked.count !== costumeAssignmentIds.length) {
          throw new ScheduleChangedError()
        }
      }

      return created
    })

    return { ok: true, paymentId: payment.id, warnings }
  } catch (error) {
    if (error instanceof ScheduleChangedError) {
      return {
        ok: false,
        error:
          "Una delle scadenze è stata pagata o segnata come non dovuta mentre registravi: nessun pagamento registrato. Ricarica la pagina.",
      }
    }
    throw error
  }
}

// Riapre tutte le scadenze e le iscrizioni chiuse da un pagamento (storno o
// eliminazione). Restituisce il numero di scadenze riaperte.
export async function releasePaymentLinks(
  tx: Prisma.TransactionClient,
  paymentId: string,
): Promise<number> {
  const reopened = await tx.paymentSchedule.updateMany({
    where: { paymentId },
    data: { paymentId: null, status: ScheduleStatus.DUE },
  })
  await tx.stageEnrollment.updateMany({
    where: { paymentId },
    data: { paid: false, paymentId: null },
  })
  await tx.costumeAssignment.updateMany({
    where: { paymentId },
    data: { paid: false, paymentId: null },
  })
  return reopened.count
}

export type ReversePaymentResult =
  | {
      ok: true
      athleteId: string
      cancelledReceiptNumber: string | null
      reopenedSchedules: string[]
    }
  | { ok: false; error: string }

export async function reversePaymentCore(params: {
  paymentId: string
  userId: string
  reason: string
}): Promise<ReversePaymentResult> {
  return prisma.$transaction(async (tx): Promise<ReversePaymentResult> => {
    // Prima il lock, poi la lettura: un'emissione in corso si aspetta, e la
    // sua ricevuta viene annullata qui sotto
    await lockPayment(tx, params.paymentId)
    const existing = await tx.payment.findFirst({
      where: { id: params.paymentId, deletedAt: null },
      select: {
        athleteId: true,
        status: true,
        paymentSchedules: { select: SCHEDULE_LINE_SELECT },
      },
    })
    if (!existing) return { ok: false, error: "Pagamento non trovato" }
    if (existing.status === PaymentStatus.REVERSED) {
      return { ok: false, error: "Pagamento già stornato" }
    }

    const reopenedSchedules = [...existing.paymentSchedules]
      .sort(compareScheduleLines)
      .map(describeScheduleAdmin)

    // Tutte le scadenze del pagamento tornano da pagare
    await releasePaymentLinks(tx, params.paymentId)

    await tx.payment.update({
      where: { id: params.paymentId },
      data: {
        status: PaymentStatus.REVERSED,
        reversalReason: params.reason,
      },
    })

    // Ricevuta emessa → annullata, con numero e data di emissione invariati
    const cancelledReceiptNumber = await cancelReceiptForPayment(tx, {
      paymentId: params.paymentId,
      userId: params.userId,
      reason: params.reason,
    })

    await tx.auditLog.create({
      data: {
        userId: params.userId,
        action: AuditAction.REVERSE_PAYMENT,
        entityType: "Payment",
        entityId: params.paymentId,
        changes: {
          reason: params.reason,
          cancelledReceiptNumber,
          reopenedSchedules,
        },
      },
    })

    return {
      ok: true,
      athleteId: existing.athleteId,
      cancelledReceiptNumber,
      reopenedSchedules,
    }
  })
}

export type DeletePaymentResult =
  | { ok: true; athleteId: string }
  | { ok: false; error: string }

// Nel Cestino, solo se non è mai nata una ricevuta: numerazione fiscale senza
// buchi, con una ricevuta emessa (anche annullata) il pagamento si storna.
export async function deletePaymentCore(
  paymentId: string,
): Promise<DeletePaymentResult> {
  return prisma.$transaction(async (tx): Promise<DeletePaymentResult> => {
    await lockPayment(tx, paymentId)
    const existing = await tx.payment.findFirst({
      where: { id: paymentId, deletedAt: null },
      select: {
        athleteId: true,
        receipt: { select: { receiptNumber: true } },
      },
    })
    if (!existing) return { ok: false, error: "Pagamento non trovato" }
    if (existing.receipt) {
      return {
        ok: false,
        error: `Il pagamento ha la ricevuta n. ${existing.receipt.receiptNumber}: non si può eliminare. Usa «Storna pagamento», che annulla la ricevuta mantenendo il numero.`,
      }
    }

    // Tutte le scadenze e le iscrizioni del pagamento tornano da pagare
    await releasePaymentLinks(tx, paymentId)
    await tx.payment.update({
      where: { id: paymentId },
      data: { deletedAt: new Date() },
    })
    return { ok: true, athleteId: existing.athleteId }
  })
}
