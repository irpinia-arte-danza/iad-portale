"use client"

import { useState } from "react"
import type { FeeType } from "@prisma/client"

import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

import type {
  AthleteWithFormRelations,
  OpenScheduleOption,
} from "../../payments/queries"
import { CollectionDialogContent } from "../../payments/_components/collection-dialog"
import { PaymentForm } from "../../payments/_components/payment-form"
import { ReceiptIssuePanel } from "../../receipts/_components/receipt-issue-panel"
import { useReceiptIssue } from "../../receipts/_components/use-receipt-issue"

export type SettleSchedule = {
  id: string
  feeType: FeeType
  // null per la quota associativa, che non è legata a un corso
  courseEnrollmentId: string | null
  courseName: string
  dueDate: Date
  amountCents: number
  // Rate da spuntare all'apertura. Assente = solo questa, com'è sempre stato
  // dalla riga di una scadenza. Vuota = quelle in ritardo (è il caso di
  // "Incassa" in testa alla scheda).
  selection?: { id: string; amountCents: number }[]
}

// Da montare una sola volta per sezione (ScheduleSettleProvider), mai dentro
// la riga della scadenza: vedi il commento nel provider.
interface ScheduleSettleDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  schedule: SettleSchedule
  athleteId: string
  athleteFirstName: string
  athleteLastName: string
  athletesForPaymentForm: AthleteWithFormRelations[]
  openSchedulesByAthlete: Record<string, OpenScheduleOption[]>
  onSuccess?: () => void
}

function formatDate(date: Date): string {
  return new Date(date).toLocaleDateString("it-IT", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}

// Stesso form di /admin/payments con la scadenza cliccata già spuntata: le
// altre scadenze aperte dell'allieva si possono aggiungere allo stesso incasso.
// undefined = nessuna scelta, e il form parte dai ritardi.
function initialScheduleIds(schedule: SettleSchedule): string[] | undefined {
  if (schedule.selection) {
    return schedule.selection.length > 0
      ? schedule.selection.map((s) => s.id)
      : undefined
  }
  return schedule.id ? [schedule.id] : undefined
}

export function ScheduleSettleDialog({
  open,
  onOpenChange,
  schedule,
  athleteId,
  athleteFirstName,
  athleteLastName,
  athletesForPaymentForm,
  openSchedulesByAthlete,
  onSuccess,
}: ScheduleSettleDialogProps) {
  const [registered, setRegistered] = useState(false)
  const receipt = useReceiptIssue()

  function handleOpenChange(next: boolean) {
    if (!next && receipt.state.phase === "issuing") return
    onOpenChange(next)
    if (!next) {
      setRegistered(false)
      receipt.reset()
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <CollectionDialogContent>
        {registered ? (
          <>
            <DialogHeader>
              <DialogTitle>Pagamento registrato</DialogTitle>
              <DialogDescription>
                {athleteLastName} {athleteFirstName}. Emetti la ricevuta adesso
                oppure più tardi dall&apos;elenco pagamenti.
              </DialogDescription>
            </DialogHeader>
            <ReceiptIssuePanel
              state={receipt.state}
              onConfirm={receipt.confirm}
              onClose={() => handleOpenChange(false)}
              dismissLabel="Chiudi senza ricevuta"
            />
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>
                {schedule.selection && schedule.selection.length !== 1
                  ? "Registra pagamento"
                  : "Salda scadenza"}
              </DialogTitle>
              <DialogDescription>
                {athleteLastName} {athleteFirstName}
                {schedule.selection && schedule.selection.length === 0
                  ? ". I contributi in ritardo sono già spuntati."
                  : schedule.selection && schedule.selection.length > 1
                    ? `. ${schedule.selection.length} scadenze già spuntate: una sola ricevuta.`
                    : ` — ${schedule.courseName} — scadenza ${formatDate(schedule.dueDate)}. Puoi spuntare altre scadenze aperte per incassarle insieme, con una sola ricevuta.`}
              </DialogDescription>
            </DialogHeader>

            <PaymentForm
              athletes={athletesForPaymentForm}
              openSchedulesByAthlete={openSchedulesByAthlete}
              initialAthleteId={athleteId}
              initialScheduleIds={initialScheduleIds(schedule)}
              onSuccess={(paymentId) => {
                setRegistered(true)
                onSuccess?.()
                void receipt.begin(paymentId)
              }}
            />
          </>
        )}
      </CollectionDialogContent>
    </Dialog>
  )
}
