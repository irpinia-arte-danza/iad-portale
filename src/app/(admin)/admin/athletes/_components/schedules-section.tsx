import { CalendarDays } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { associationFeeDescription } from "@/lib/fees/association-fee-label"
import {
  reminderSummaryLabel,
  type ReminderSummary,
} from "@/lib/scadenze/reminder-trace"
import { statusTone, TONE_BADGE } from "@/lib/status/tone"
import {
  computeScheduleDisplayStatus,
  type ScheduleDisplayStatus,
} from "@/lib/utils/schedule-status"

import type {
  AthleteAssociationSchedule,
  AthleteEnrollment,
  AthletePaymentSchedule,
} from "../queries"
import { AmountOffReference } from "@/components/payments/amount-off-reference"

import { ScheduleRowActions } from "./schedule-row-actions"

import { receiptPdfHref } from "@/lib/receipts/types"
import { PAYMENT_METHOD_LABELS } from "@/lib/schemas/payment"
import { formatDateShort, formatEuro } from "@/lib/utils/format"

type FlattenedSchedule = AthletePaymentSchedule & {
  courseName: string
  // null per la quota associativa, che non è legata a un corso
  enrollmentId: string | null
  // Importo "di listino" con cui confrontare quello della scadenza: la quota
  // mensile del corso. null per la quota associativa, il cui importo dell'anno
  // non arriva fino qui.
  referenceAmountCents: number | null
}

// Il dialog "Salda" non sta più qui dentro: lo monta la pagina, una volta
// sola, fuori dalle schede (vedi ScheduleSettleProvider e §17.38).
interface SchedulesSectionProps {
  enrollments: AthleteEnrollment[]
  associationSchedules: AthleteAssociationSchedule[]
  // Per rata: quando e come è stata sollecitata
  reminders: Record<string, ReminderSummary>
}

function formatDate(date: Date): string {
  return new Date(date).toLocaleDateString("it-IT", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}

function flatten(
  enrollments: AthleteEnrollment[],
  associationSchedules: AthleteAssociationSchedule[],
): FlattenedSchedule[] {
  const association = associationSchedules.map((s) => ({
    ...s,
    courseName: associationFeeDescription(s.academicYear.label),
    enrollmentId: null,
    referenceAmountCents: null,
  }))
  const monthly = enrollments.flatMap((e) =>
    e.paymentSchedules.map((s) => ({
      ...s,
      courseName: e.course.name,
      enrollmentId: e.id,
      referenceAmountCents:
        s.feeType === "MONTHLY" ? e.course.monthlyFeeCents : null,
    })),
  )
  return [...association, ...monthly]
}

export function SchedulesSection({
  enrollments,
  associationSchedules,
  reminders,
}: SchedulesSectionProps) {
  const all = flatten(enrollments, associationSchedules)

  const overdue = all
    .filter((s) => computeScheduleDisplayStatus(s) === "OVERDUE")
    .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())

  const due = all
    .filter((s) => computeScheduleDisplayStatus(s) === "DUE")
    .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())

  const future = all
    .filter((s) => computeScheduleDisplayStatus(s) === "FUTURE")
    .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())

  const paid = all
    .filter((s) => s.status === "PAID")
    .sort((a, b) => b.dueDate.getTime() - a.dueDate.getTime())

  const waived = all
    .filter((s) => s.status === "WAIVED")
    .sort((a, b) => b.dueDate.getTime() - a.dueDate.getTime())

  const groups: {
    key: string
    label: string
    items: FlattenedSchedule[]
  }[] = [
    { key: "OVERDUE", label: "In ritardo", items: overdue },
    { key: "DUE", label: "In scadenza", items: due },
    { key: "FUTURE", label: "Prossime", items: future },
    { key: "PAID", label: "Pagate", items: paid },
    { key: "WAIVED", label: "Non dovute", items: waived },
  ]

  return (
    <Card>
        <CardHeader>
          <CardTitle>Scadenze</CardTitle>
          <CardDescription>
            Contributo di iscrizione annuale e contributi mensili, generati automaticamente
            all&apos;iscrizione ai corsi.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {all.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <CalendarDays className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
              <h3 className="text-sm font-medium">Nessuna scadenza</h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Le scadenze vengono generate automaticamente quando iscrivi
                l&apos;allieva a un corso.
              </p>
            </div>
          ) : (
            <>
              <div className="mb-4 flex flex-wrap gap-2">
                <Badge
                  variant="outline"
                  className={contributionsTone(overdue.length > 0)}
                >
                  {overdue.length} In ritardo
                </Badge>
                <Badge variant="outline">{due.length} In scadenza</Badge>
                <Badge variant="outline">{future.length} Prossime</Badge>
                <Badge variant="secondary">{paid.length} Pagate</Badge>
                <Badge variant="outline">{waived.length} Non dovute</Badge>
              </div>

              <div className="space-y-6">
                {groups
                  .filter((g) => g.items.length > 0)
                  .map((group) => (
                    <section key={group.key} className="space-y-2">
                      <h4 className="text-xs font-semibold uppercase text-muted-foreground">
                        {group.label}
                      </h4>
                      <ul className="space-y-2">
                        {group.items.map((s) => (
                          <ScheduleRow key={s.id} schedule={s} reminders={reminders[s.id]} />
                        ))}
                      </ul>
                    </section>
                  ))}
              </div>
            </>
          )}
      </CardContent>
    </Card>
  )
}

// «il 05/10/2026 · Contanti · ricevuta 295»: per rispondere allo sportello
// senza andare a cercare il pagamento
function PaidDetails({
  payment,
}: {
  payment: NonNullable<AthletePaymentSchedule["payment"]>
}) {
  const { receipt } = payment
  return (
    <span className="text-xs text-muted-foreground">
      il {formatDateShort(payment.paymentDate)} ·{" "}
      {PAYMENT_METHOD_LABELS[payment.method]} ·{" "}
      {receipt ? (
        <a
          href={receiptPdfHref(receipt.id)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center underline underline-offset-4 pointer-coarse:min-h-11"
        >
          ricevuta {receipt.receiptNumber}
          {receipt.status === "CANCELLED" ? " (annullata)" : null}
        </a>
      ) : (
        "ricevuta non emessa"
      )}
    </span>
  )
}

function ScheduleRow({
  schedule,
  reminders,
}: {
  schedule: FlattenedSchedule
  reminders: ReminderSummary | undefined
}) {
  const displayStatus = computeScheduleDisplayStatus(schedule)

  return (
    // Sul telefono i tasti vanno sotto: Incassa, Non dovuta e «…» in riga
    // con data, corso e importo non ci stanno
    <li className="flex flex-col gap-3 rounded-md border p-3 md:flex-row md:items-center md:justify-between md:gap-4">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
        <span className="font-medium">{formatDate(schedule.dueDate)}</span>
        <span className="text-sm text-muted-foreground">
          {schedule.courseName}
        </span>
        <span className="font-mono text-sm">
          {formatEuro(schedule.amountCents)}
        </span>
        <AmountOffReference
          amountCents={schedule.amountCents}
          referenceAmountCents={schedule.referenceAmountCents}
          isPaid={schedule.status === "PAID"}
        />
        <StatusBadge status={displayStatus} />
        {schedule.status === "PAID" && schedule.payment ? (
          <PaidDetails payment={schedule.payment} />
        ) : null}
        {/* Sulle pagate e non dovute la storia dei solleciti non serve più */}
        {reminders?.last && schedule.status === "DUE" ? (
          <span className="text-xs text-muted-foreground">
            {reminderSummaryLabel(reminders)}
          </span>
        ) : null}
      </div>
      <ScheduleRowActions
        schedule={{
          id: schedule.id,
          status: schedule.status,
          displayStatus,
          feeType: schedule.feeType,
          courseEnrollmentId: schedule.enrollmentId,
          courseName: schedule.courseName,
          dueDate: schedule.dueDate,
          amountCents: schedule.amountCents,
          waiverReason: schedule.waiverReason,
          paymentId: schedule.paymentId,
          referenceAmountCents: schedule.referenceAmountCents,
        }}
      />
    </li>
  )
}

// Lo stesso colore di Scadenze: ambra il ritardo, il resto neutro
function contributionsTone(overdue: boolean): string {
  return TONE_BADGE[statusTone({ kind: "contributions", overdue })]
}

function StatusBadge({ status }: { status: ScheduleDisplayStatus }) {
  if (status === "OVERDUE") {
    return (
      <Badge variant="outline" className={contributionsTone(true)}>
        In ritardo
      </Badge>
    )
  }
  if (status === "DUE") {
    return <Badge variant="outline">In scadenza</Badge>
  }
  if (status === "FUTURE") {
    return <Badge variant="outline">Prossima</Badge>
  }
  if (status === "PAID") {
    return (
      <Badge
        variant="outline"
        className="border-emerald-500/40 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200"
      >
        Pagata
      </Badge>
    )
  }
  return <Badge variant="secondary">Non dovuta</Badge>
}
