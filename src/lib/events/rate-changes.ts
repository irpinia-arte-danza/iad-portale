import "server-only"

import type { PaymentMode, Prisma } from "@prisma/client"

import {
  countRates,
  type UnpaidRatesChoice,
  type UnpaidRatesQuestion,
} from "@/lib/fees/unpaid-rates"
import { prisma } from "@/lib/prisma"
import { computeScheduleDueDate, startOfUTCDate } from "@/lib/stages/stage-due-date"
import { formatDateShortWithArticle, formatEuro } from "@/lib/utils/format"

// ─────────────────────────────────────────────────────────────────────────
// Importi e scadenze di stage, saggio e costumi cambiati dopo le conferme:
// che ne è delle rate già create (la domanda: src/lib/fees/unpaid-rates.ts).
//
// Una rata «ha i valori vecchi» se il suo importo, o la sua scadenza, è
// proprio quello di prima: ritoccata a mano per una famiglia, resta com'è.
// Importo e data si guardano uno per uno.
// ─────────────────────────────────────────────────────────────────────────

const UNPAID = {
  deletedAt: null,
  status: { in: ["DUE", "OVERDUE"] },
  paymentId: null,
} satisfies Prisma.PaymentScheduleWhereInput

const RATE_SELECT = {
  id: true,
  amountCents: true,
  dueDate: true,
} satisfies Prisma.PaymentScheduleSelect

type Rate = { id: string; amountCents: number; dueDate: Date }
type Change<T> = { from: T; to: T }

export type RateUpdate = Rate & { newAmountCents?: number; newDueDate?: Date }

// null se la rata non ha nessuno dei due valori vecchi
export function rateUpdate(
  rate: Rate,
  amount: Change<number>,
  due: Change<Date>,
): RateUpdate | null {
  const newAmount =
    amount.from !== amount.to && rate.amountCents === amount.from
  const newDue =
    due.from.getTime() !== due.to.getTime() &&
    rate.dueDate.getTime() === due.from.getTime()
  if (!newAmount && !newDue) return null
  return {
    id: rate.id,
    amountCents: rate.amountCents,
    dueDate: rate.dueDate,
    ...(newAmount ? { newAmountCents: amount.to } : {}),
    ...(newDue ? { newDueDate: due.to } : {}),
  }
}

// ── Saggio ──────────────────────────────────────────────────────────────

export type ShowcaseTerms = {
  firstInstallmentCents: number
  secondInstallmentCents: number
  firstDeadline: Date
  secondDeadline: Date
}

export function showcaseRateUpdate(
  rate: Rate & { feeType: string; paymentMode: PaymentMode | null },
  before: ShowcaseTerms,
  after: ShowcaseTerms,
): RateUpdate | null {
  const first = { from: before.firstDeadline, to: after.firstDeadline }
  if (rate.feeType === "COSTUME") {
    // Del saggio segue solo la data: il prezzo è del costume
    return rateUpdate(rate, { from: 0, to: 0 }, first)
  }
  if (rate.feeType === "SHOWCASE_2") {
    return rateUpdate(
      rate,
      { from: before.secondInstallmentCents, to: after.secondInstallmentCents },
      { from: before.secondDeadline, to: after.secondDeadline },
    )
  }
  const amount = (t: ShowcaseTerms) =>
    t.firstInstallmentCents +
    (rate.paymentMode === "SINGLE" ? t.secondInstallmentCents : 0)
  return rateUpdate(rate, { from: amount(before), to: amount(after) }, first)
}

export async function showcaseRateUpdates(
  showcaseId: string,
  before: ShowcaseTerms,
  after: ShowcaseTerms,
): Promise<RateUpdate[]> {
  // Le allieve nel Cestino restano fuori, come dai conteggi
  const participation = { showcaseId, athlete: { deletedAt: null } }
  const rates = await prisma.paymentSchedule.findMany({
    where: {
      ...UNPAID,
      OR: [
        { showcaseParticipation: participation },
        { costumeAssignment: { participation } },
      ],
    },
    select: {
      ...RATE_SELECT,
      feeType: true,
      showcaseParticipation: { select: { paymentMode: true } },
    },
  })
  return rates.flatMap(({ showcaseParticipation, ...rate }) => {
    const paymentMode = showcaseParticipation?.paymentMode ?? null
    return showcaseRateUpdate({ ...rate, paymentMode }, before, after) ?? []
  })
}

export function showcaseDetails(before: ShowcaseTerms, after: ShowcaseTerms): string[] {
  return [
    euroLine("Caparra", before.firstInstallmentCents, after.firstInstallmentCents),
    dateLine("Scadenza caparra", before.firstDeadline, after.firstDeadline),
    euroLine("Saldo", before.secondInstallmentCents, after.secondInstallmentCents),
    dateLine("Scadenza saldo", before.secondDeadline, after.secondDeadline),
  ].flat()
}

// ── Stage ───────────────────────────────────────────────────────────────

export type StageTerms = {
  feeCents: number
  date: Date
  registrationDeadline: Date | null
}

export function stageRateUpdate(
  rate: Rate & { createdAt: Date },
  before: StageTerms,
  after: StageTerms,
  today: Date = startOfUTCDate(new Date()),
): RateUpdate | null {
  // La scadenza calcolata il giorno dell'iscrizione, prima e dopo
  const dueAt = (t: StageTerms, day: Date) =>
    computeScheduleDueDate(t.date, t.registrationDeadline, day)
  const enrolledOn = startOfUTCDate(rate.createdAt)
  const from = dueAt(before, enrolledOn)
  const moved = from.getTime() !== dueAt(after, enrolledOn).getTime()
  return rateUpdate(
    rate,
    { from: before.feeCents, to: after.feeCents },
    { from, to: moved ? dueAt(after, today) : from },
  )
}

export async function stageRateUpdates(
  stageId: string,
  before: StageTerms,
  after: StageTerms,
): Promise<RateUpdate[]> {
  const rates = await prisma.paymentSchedule.findMany({
    where: {
      ...UNPAID,
      stageEnrollment: { stageId, athlete: { deletedAt: null } },
    },
    select: { ...RATE_SELECT, createdAt: true },
  })
  return rates.flatMap((rate) => stageRateUpdate(rate, before, after) ?? [])
}

export function stageDetails(before: StageTerms, after: StageTerms): string[] {
  const due = (t: StageTerms) =>
    computeScheduleDueDate(t.date, t.registrationDeadline, new Date(0))
  return [
    euroLine("Contributo", before.feeCents, after.feeCents),
    dateLine("Scadenza", due(before), due(after)),
  ].flat()
}

// ── Costume ─────────────────────────────────────────────────────────────

export async function costumeRateUpdates(
  costumeId: string,
  beforeCents: number,
  afterCents: number,
): Promise<RateUpdate[]> {
  if (beforeCents === afterCents) return []
  const rates = await prisma.paymentSchedule.findMany({
    where: {
      ...UNPAID,
      amountCents: beforeCents,
      costumeAssignment: {
        costumeId,
        participation: { athlete: { deletedAt: null } },
      },
    },
    select: RATE_SELECT,
  })
  return rates.map((rate) => ({ ...rate, newAmountCents: afterCents }))
}

export function costumeDetails(beforeCents: number, afterCents: number): string[] {
  return euroLine("Costo", beforeCents, afterCents)
}

// ── La domanda e l'aggiornamento ────────────────────────────────────────

function euroLine(label: string, from: number, to: number): string[] {
  return from === to ? [] : [`${label}: da ${formatEuro(from)} a ${formatEuro(to)}`]
}

function dateLine(label: string, from: Date, to: Date): string[] {
  return from.getTime() === to.getTime()
    ? []
    : [
        `${label}: era ${formatDateShortWithArticle(from)}, diventa ${formatDateShortWithArticle(to)}`,
      ]
}

export function rateChangeQuestion(
  updates: RateUpdate[],
  details: string[],
): UnpaidRatesQuestion | null {
  if (updates.length === 0) return null
  const one = updates.length === 1
  // Una rata da zero euro non esiste: si segna «non dovuta»
  const toZero = updates.some((u) => u.newAmountCents === 0)
  const keep = `${one ? "Resta" : "Restano"} con importo e scadenza di prima.`
  return {
    title: `${countRates(updates.length)} ${one ? "ha" : "hanno"} ancora i valori vecchi`,
    details,
    keepText: toZero
      ? `${keep} Se non ${one ? "è più dovuta" : "sono più dovute"}, segnalo nella scheda dell'allieva.`
      : `${keep} I valori nuovi valgono da adesso in poi.`,
    updateText: toZero
      ? null
      : `${one ? "Prende" : "Prendono"} i valori nuovi. Le rate pagate, o cambiate a mano, non si toccano.`,
    months: [],
  }
}

// Nella transazione del salvataggio. La condizione si ripete nella scrittura:
// una rata pagata mentre il riquadro era aperto non si tocca.
export async function applyRateUpdates(
  tx: Prisma.TransactionClient,
  updates: RateUpdate[],
  choice: UnpaidRatesChoice | undefined,
): Promise<number> {
  if (choice?.mode !== "UPDATE") return 0
  if (updates.some((u) => u.newAmountCents === 0)) return 0

  // Le rate con lo stesso prima e dopo si scrivono insieme
  const groups = new Map<string, RateUpdate[]>()
  for (const u of updates) {
    const key = [u.amountCents, u.dueDate, u.newAmountCents, u.newDueDate]
      .map((v) => (v instanceof Date ? v.getTime() : v))
      .join("|")
    groups.set(key, [...(groups.get(key) ?? []), u])
  }

  let updated = 0
  for (const group of groups.values()) {
    const [{ amountCents, dueDate, newAmountCents, newDueDate }] = group
    const result = await tx.paymentSchedule.updateMany({
      where: { ...UNPAID, id: { in: group.map((u) => u.id) }, amountCents, dueDate },
      data: { amountCents: newAmountCents, dueDate: newDueDate },
    })
    updated += result.count
  }
  return updated
}
