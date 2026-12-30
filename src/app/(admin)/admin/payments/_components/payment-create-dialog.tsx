"use client"

import { usePathname, useRouter } from "next/navigation"
import { useState } from "react"
import { Plus } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"

import { ReceiptIssuePanel } from "../../receipts/_components/receipt-issue-panel"
import { useReceiptIssue } from "../../receipts/_components/use-receipt-issue"
import type { AthleteWithFormRelations, OpenScheduleOption } from "../queries"
import { CollectionDialogContent } from "./collection-dialog"
import { PaymentForm } from "./payment-form"

interface PaymentCreateDialogProps {
  athletes: AthleteWithFormRelations[]
  openSchedulesByAthlete: Record<string, OpenScheduleOption[]>
  // Incasso che arriva dalla ricerca, con l'allieva già scelta. Il dialog è
  // sempre questo, non uno nuovo.
  preselectedAthleteId?: string
  // In dashboard il tasto sta accanto a "Aggiungi allieva" e dice cosa si
  // sta facendo lì: incassare. Nell'elenco Pagamenti resta "Registra
  // pagamento", che è il nome dell'elenco.
  triggerLabel?: string
}

export function PaymentCreateDialog({
  athletes,
  openSchedulesByAthlete,
  preselectedAthleteId,
  triggerLabel = "Registra pagamento",
}: PaymentCreateDialogProps) {
  const router = useRouter()
  const pathname = usePathname()
  // Con l'allieva già scelta il dialog è il motivo per cui si è arrivati
  // qui: si apre da solo
  const [open, setOpen] = useState(Boolean(preselectedAthleteId))
  const [registered, setRegistered] = useState(false)
  const receipt = useReceiptIssue()

  function handleOpenChange(next: boolean) {
    if (!next && receipt.state.phase === "issuing") return
    setOpen(next)
    if (!next) {
      setRegistered(false)
      receipt.reset()
      // Via il parametro dall'indirizzo: un refresh non deve riaprire
      // l'incasso di prima
      if (preselectedAthleteId) router.replace(pathname)
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="h-4 w-4" />
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <CollectionDialogContent>
        {registered ? (
          <>
            {/* Scenario sportello: la famiglia è davanti, la ricevuta si emette subito */}
            <DialogHeader>
              <DialogTitle>Pagamento registrato</DialogTitle>
              <DialogDescription>
                Emetti la ricevuta adesso se la famiglia è presente, oppure più
                tardi dall&apos;elenco pagamenti.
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
              <DialogTitle>Registra pagamento</DialogTitle>
              <DialogDescription>
                I contributi in ritardo sono già spuntati. Anche più mesi
                insieme, con una sola ricevuta.
              </DialogDescription>
            </DialogHeader>
            <PaymentForm
              key={preselectedAthleteId ?? "nuovo"}
              initialAthleteId={preselectedAthleteId}
              athletes={athletes}
              openSchedulesByAthlete={openSchedulesByAthlete}
              onSuccess={(paymentId) => {
                setRegistered(true)
                void receipt.begin(paymentId)
              }}
            />
          </>
        )}
      </CollectionDialogContent>
    </Dialog>
  )
}
