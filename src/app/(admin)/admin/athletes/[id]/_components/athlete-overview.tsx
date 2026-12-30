"use client"

import { useState } from "react"
import { CalendarDays, ChevronDown, MessageCircle, Wallet } from "lucide-react"
import type { PaymentMethod } from "@prisma/client"

import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { ReceiptEmailActions } from "@/app/(admin)/admin/receipts/_components/receipt-email-actions"
import { SendReminderDialog } from "@/app/(admin)/admin/scadenze/_components/send-reminder-dialog"
import type { AthleteRecentPayment } from "@/app/(admin)/admin/athletes/queries"
import type { OpenScheduleOption } from "@/app/(admin)/admin/payments/queries"
import { receiptPdfHref } from "@/lib/receipts/types"
import { WaiveScheduleMenu } from "@/app/(admin)/admin/athletes/_components/schedule-waive-actions"
import { dueLabel } from "@/lib/scadenze/due-label"
import { splitOpenSchedules } from "@/lib/scadenze/due-now"
import {
  NEVER_REMINDED,
  reminderSummaryLabel,
  type ReminderSummary,
} from "@/lib/scadenze/reminder-trace"
import { canRemind } from "@/lib/scadenze/still-due"
import { TONE_TEXT } from "@/lib/status/tone"
import { formatDateShort, formatEuro } from "@/lib/utils/format"
import { cn } from "@/lib/utils"

import { useOpenScheduleSettle } from "../../_components/schedule-settle-provider"

// ─────────────────────────────────────────────────────────────────────────
// La panoramica: a sinistra i soldi, a destra quello che manca.
//
// È la schermata che si guarda con la famiglia davanti: cosa c'è da
// incassare, cosa è stato appena incassato (con la ricevuta da consegnare) e
// cosa resta da completare. Tutto il resto sta nelle altre schede.
// ─────────────────────────────────────────────────────────────────────────

const METHOD_LABEL: Record<PaymentMethod, string> = {
  CASH: "Contanti",
  TRANSFER: "Bonifico",
  POS: "POS",
  SUMUP_LINK: "Link SumUp",
  OTHER: "Altro",
}

function OpenScheduleRow({
  schedule: s,
  reminders,
  now,
  onSettle,
  onRemind,
}: {
  schedule: OpenScheduleOption
  reminders: ReminderSummary
  now: Date
  onSettle: () => void
  onRemind: () => void
}) {
  const due = dueLabel(s.dueDate, now)
  return (
    <li
      // Sotto 1536 (e nel pannello) importo e tasti stanno SEMPRE sotto il
      // titolo: su iPad e portatile, accanto, del titolo restava «Contribut…»
      // e non si leggeva il mese
      className="flex flex-col gap-2 rounded-md border p-3 2xl:flex-row 2xl:items-center 2xl:justify-between in-panel:flex-col in-panel:items-stretch"
    >
      <div className="min-w-0">
        <p className="text-sm font-medium break-words">
          {s.description}
        </p>
        <p
          className={cn(
            "text-xs",
            due.tone === "fix"
              ? TONE_TEXT[due.tone]
              : "text-muted-foreground",
          )}
        >
          {formatDateShort(s.dueDate)} · {due.text}
        </p>
        {reminders.last || canRemind(s, now) ? (
          <p className="text-xs text-muted-foreground">
            {reminderSummaryLabel(reminders, now)}
          </p>
        ) : null}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <span className="mr-auto font-mono text-sm 2xl:mr-0 in-panel:mr-auto">
          {formatEuro(s.amountCents)}
        </span>
        <Button
          size="sm"
          className="h-11 md:h-9"
          onClick={onSettle}
        >
          Incassa
        </Button>
        {canRemind(s, now) ? (
          <Button
            size="sm"
            variant="outline"
            className="h-11 md:h-9"
            onClick={onRemind}
          >
            <MessageCircle className="h-4 w-4" />
            Sollecita
          </Button>
        ) : null}
        {/* «Segna come non dovuta» nel menu «…». Le rate di
            qui sono tutte aperte (DUE) */}
        <WaiveScheduleMenu
          schedule={{
            id: s.id,
            status: "DUE",
            courseName: s.description,
            dueDate: s.dueDate,
            amountCents: s.amountCents,
          }}
        />
      </div>
    </li>
  )
}

interface AthleteOverviewProps {
  athlete: { id: string; firstName: string; lastName: string }
  openSchedules: OpenScheduleOption[]
  // Per rata: quando e come è stata sollecitata
  reminders: Record<string, ReminderSummary>
  recentPayments: AthleteRecentPayment[]
  // Colonna di destra: "Da completare" e i corsi dell'anno
  checklist: React.ReactNode
  courses: React.ReactNode
}

export function AthleteOverview({
  athlete,
  openSchedules,
  reminders,
  recentPayments,
  checklist,
  courses,
}: AthleteOverviewProps) {
  const openSettle = useOpenScheduleSettle()
  const [reminderScheduleId, setReminderScheduleId] = useState<string | null>(
    null,
  )

  const today = new Date()
  const { now, later, nowCents, overdueCents, laterCents } =
    splitOpenSchedules(openSchedules, today)
  const athleteRef = {
    id: athlete.id,
    firstName: athlete.firstName,
    lastName: athlete.lastName,
  }

  function settle(selection: OpenScheduleOption[]) {
    const first = selection[0]
    openSettle({
      id: first?.id ?? "",
      feeType: first?.feeType ?? "OTHER",
      courseEnrollmentId: null,
      courseName: first?.description ?? "Pagamento",
      dueDate: first?.dueDate ?? new Date(),
      amountCents: first?.amountCents ?? 0,
      selection: selection.map((s) => ({
        id: s.id,
        amountCents: s.amountCents,
      })),
      athlete: athleteRef,
    })
  }

  return (
    <>
      {/* Una colonna (telefono, iPad verticale, pannello): prima quello che
          manca. Due colonne: a sinistra i soldi, a destra quello che manca e
          sotto i corsi */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:grid-rows-[auto_1fr] in-panel:grid-cols-1 in-panel:grid-rows-none">
        <div className="min-w-0 empty:hidden lg:[grid-area:1/2] in-panel:[grid-area:auto]">
          {checklist}
        </div>
        <div className="flex min-w-0 flex-col gap-4 lg:[grid-area:1/1/3] in-panel:[grid-area:auto]">
          <Card>
            {/* flex-wrap: sul telefono «Incassa tutte» va a capo sotto il titolo */}
            <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
              <div className="min-w-0 space-y-1.5">
                <CardTitle>Da incassare adesso</CardTitle>
                <CardDescription>
                  {openSchedules.length === 0
                    ? "Nessun contributo aperto."
                    : [
                        overdueCents > 0
                          ? `In ritardo ${formatEuro(overdueCents)}`
                          : "Nessun ritardo",
                        nowCents > overdueCents
                          ? `prossima scadenza ${formatEuro(nowCents - overdueCents)}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                </CardDescription>
              </div>
              {now.length > 1 ? (
                <Button
                  size="sm"
                  className="h-11 shrink-0"
                  onClick={() => settle(now)}
                >
                  <Wallet className="h-4 w-4" />
                  Incassa tutte · {formatEuro(nowCents)}
                </Button>
              ) : null}
            </CardHeader>
            <CardContent>
              {openSchedules.length === 0 ? (
                <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
                  Tutto pagato.
                </p>
              ) : (
                <ul className="space-y-2">
                  {now.map((s) => (
                    <OpenScheduleRow
                      key={s.id}
                      schedule={s}
                      reminders={reminders[s.id] ?? NEVER_REMINDED}
                      now={today}
                      onSettle={() => settle([s])}
                      onRemind={() => setReminderScheduleId(s.id)}
                    />
                  ))}
                </ul>
              )}
              {later.length > 0 ? (
                <Collapsible className="group/later mt-3">
                  <CollapsibleTrigger asChild>
                    <Button
                      variant="ghost"
                      className="h-11 w-full justify-between px-3 font-normal text-muted-foreground"
                    >
                      <span>
                        Mesi successivi ({later.length}) ·{" "}
                        <span className="font-mono">
                          {formatEuro(laterCents)}
                        </span>
                      </span>
                      <ChevronDown className="h-4 w-4 transition-transform group-data-[state=open]/later:rotate-180" />
                    </Button>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <ul className="space-y-2 pt-2">
                      {later.map((s) => (
                        <OpenScheduleRow
                          key={s.id}
                          schedule={s}
                          reminders={reminders[s.id] ?? NEVER_REMINDED}
                          now={today}
                          onSettle={() => settle([s])}
                          onRemind={() => setReminderScheduleId(s.id)}
                        />
                      ))}
                    </ul>
                  </CollapsibleContent>
                </Collapsible>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Ultimi pagamenti</CardTitle>
              <CardDescription>
                Gli ultimi tre, con la ricevuta da consegnare.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {recentPayments.length === 0 ? (
                <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
                  Nessun pagamento registrato.
                </p>
              ) : (
                <ul className="space-y-3">
                  {recentPayments.map((p) => (
                    <li key={p.id} className="rounded-md border p-3">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">
                            {p.description}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {formatDateShort(p.paymentDate)} ·{" "}
                            {METHOD_LABEL[p.method]}
                          </p>
                        </div>
                        <span className="font-mono text-sm">
                          {formatEuro(p.amountCents)}
                        </span>
                      </div>
                      {p.receipt ? (
                        // In colonna: accanto al numero i tasti avevano 200 px
                        // e «Invia per email» si troncava
                        <div className="mt-2 flex flex-col gap-2">
                          <a
                            href={receiptPdfHref(p.receipt.id)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="self-start font-mono text-xs underline underline-offset-4"
                          >
                            {p.receipt.receiptNumber}
                          </a>
                          <ReceiptEmailActions
                            receiptId={p.receipt.id}
                            receiptNumber={p.receipt.receiptNumber}
                            athleteName={`${athlete.firstName} ${athlete.lastName}`}
                            status={p.receipt.status}
                          />
                        </div>
                      ) : (
                        <p className="mt-2 text-xs text-muted-foreground">
                          Ricevuta non ancora emessa.
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="min-w-0 lg:[grid-area:2/2] in-panel:[grid-area:auto]">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <CalendarDays className="h-4 w-4 text-muted-foreground" />
                Corsi dell&apos;anno
              </CardTitle>
            </CardHeader>
            <CardContent>{courses}</CardContent>
          </Card>
        </div>
      </div>

      <SendReminderDialog
        open={reminderScheduleId !== null}
        onOpenChange={(open) => {
          if (!open) setReminderScheduleId(null)
        }}
        scheduleIds={reminderScheduleId ? [reminderScheduleId] : []}
      />
    </>
  )
}
