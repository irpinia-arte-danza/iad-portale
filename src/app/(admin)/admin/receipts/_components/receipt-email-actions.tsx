"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { Download, HandCoins, Loader2, Mail, Pencil, Printer, RefreshCw } from "lucide-react"
import { toast } from "sonner"
import type { ReceiptStatus } from "@prisma/client"

import { Button } from "@/components/ui/button"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  NEVER_SENT,
  receiptEmailBlocker,
  sendButtonLabel,
  wasSent,
} from "@/lib/receipts/receipt-email"
import { NEVER_SHARED, shareStateLabel } from "@/lib/receipts/receipt-share"
import { receiptPdfDownloadHref, receiptPdfHref } from "@/lib/receipts/types"
import { TONE_TEXT } from "@/lib/status/tone"
import { cn } from "@/lib/utils"
import { formatDateShort } from "@/lib/utils/format"
import { callAction } from "@/lib/actions/call-action"

import {
  getReceiptDeliveryInfo,
  markReceiptDeliveredByHand,
  sendReceiptByEmail,
  type ReceiptDeliveryInfo,
} from "../actions"
import {
  RECEIPT_ACTION_CLASS,
  RECEIPT_ACTION_LAST_ODD_CLASS,
  ReceiptActionsGrid,
} from "./receipt-actions-grid"
import { ShareReceiptButton } from "./share-receipt-button"
import { useFileShareSupport } from "./use-file-share-support"

const NOTHING_YET: ReceiptDeliveryInfo = {
  email: NEVER_SENT,
  share: NEVER_SHARED,
  handDeliveredAt: null,
  recipient: { email: null, profileHref: null },
}

type Props = {
  receiptId: string
  receiptNumber: string
  athleteName: string
  status: ReceiptStatus
}

// Stato dell'invio e azioni sulla singola ricevuta: subito dopo l'emissione e
// nel pannello del pagamento. Lo stato si carica all'apertura, così non serve
// passarlo attraverso la query del pagamento.
//
// null se non c'è niente da dire o se la lettura non è riuscita
async function loadInfo(receiptId: string): Promise<ReceiptDeliveryInfo | null> {
  const loaded = await callAction(async () => ({
    ok: true as const,
    info: await getReceiptDeliveryInfo(receiptId),
  }))
  return loaded.ok ? loaded.info : null
}

// L'ordine di rilievo dei tasti segue il mezzo con cui la ricevuta viene
// consegnata davvero: da iPad è WhatsApp, quindi dove il browser condivide
// file "Condividi" è il tasto pieno e l'email passa a outline. Su desktop,
// dove la condivisione di file non c'è, l'email resta il tasto pieno.
export function ReceiptEmailActions({
  receiptId,
  receiptNumber,
  athleteName,
  status,
}: Props) {
  const [info, setInfo] = useState<ReceiptDeliveryInfo | null>(null)
  const [sending, setSending] = useState(false)
  const [handOpen, setHandOpen] = useState(false)
  const [marking, setMarking] = useState(false)
  const canShareFiles = useFileShareSupport()

  const recipient = info?.recipient ?? null
  const blocker = receiptEmailBlocker({
    status,
    recipientEmail: recipient?.email ?? null,
  })

  useEffect(() => {
    let alive = true
    void loadInfo(receiptId).then((loaded) => {
      if (alive) setInfo(loaded ?? NOTHING_YET)
    })
    return () => {
      alive = false
    }
  }, [receiptId])

  function reload() {
    void loadInfo(receiptId).then((loaded) => {
      // Non letto: lo stato mostrato resta quello di prima. Non è un errore
      // da segnalare, l'azione è comunque avvenuta
      if (loaded) setInfo(loaded)
    })
  }

  async function send() {
    setSending(true)
    try {
      const result = await callAction(() => sendReceiptByEmail(receiptId))
      if (result.ok) {
        toast.success(`Ricevuta inviata a ${result.recipient}`)
        reload()
      } else {
        toast.error(result.error)
      }
    } finally {
      setSending(false)
    }
  }

  async function markByHand() {
    setMarking(true)
    try {
      const result = await callAction(() => markReceiptDeliveredByHand(receiptId))
      if (result.ok) {
        toast.success(`Ricevuta n. ${receiptNumber} segnata come consegnata`)
        setHandOpen(false)
        reload()
      } else {
        toast.error(result.error)
      }
    } finally {
      setMarking(false)
    }
  }

  const email = info?.email ?? null
  const sent = email ? wasSent(email) : false
  // Riga a sé: dice quel poco che si sa di una condivisione, cioè che il
  // documento è uscito di qui e quando. Mai al posto dello stato di invio.
  const shared = info ? shareStateLabel(info.share) : null
  const bounced = status === "CANCELLED" ? null : (email?.bounced ?? null)
  // La scheda del pagante, quando è lì che si sblocca l'invio: manca l'email,
  // o si rimanderebbe allo stesso indirizzo che l'ha respinta
  const stillBounces = bounced !== null && bounced.recipient === recipient?.email
  const fixHref =
    status !== "CANCELLED" && (stillBounces || recipient?.email === null)
      ? recipient?.profileHref
      : null

  return (
    <div className="space-y-2">
      {bounced ? (
        <p className={cn("text-xs", TONE_TEXT.block)}>
          Email tornata indietro il {formatDateShort(bounced.at)} da{" "}
          {bounced.recipient}: {bounced.reason}
        </p>
      ) : null}
      <p className="text-xs text-muted-foreground">
        {email === null
          ? "…"
          : blocker
            ? blocker
            : sent
              ? `Inviata il ${formatDateShort(email.lastSentAt!)} a ${email.lastRecipient}${
                  email.sendCount > 1 ? ` · ${email.sendCount} invii` : ""
                }`
              : bounced
                ? `Il prossimo invio va a ${recipient?.email}`
                : `Non ancora inviata · ${recipient?.email}`}
      </p>
      {fixHref ? (
        <Button asChild variant="outline" className="h-11">
          <Link href={fixHref}>
            <Pencil className="h-4 w-4" />
            {stillBounces ? "Correggi l'email" : "Aggiungi l'email"}
          </Link>
        </Button>
      ) : null}
      {shared ? (
        <p className="text-xs text-muted-foreground">{shared}</p>
      ) : null}
      {info?.handDeliveredAt ? (
        <p className="text-xs text-muted-foreground">
          Consegnata a mano il {formatDateShort(info.handDeliveredAt)}
        </p>
      ) : null}

      {/* 2×2 sotto 640 px di contenitore (telefono, pannello, dialog), una
          riga sopra: vedi receipt-actions-grid.tsx */}
      <ReceiptActionsGrid>
        <Button asChild variant="outline" className={RECEIPT_ACTION_CLASS}>
          <a href={receiptPdfHref(receiptId)} target="_blank" rel="noopener noreferrer">
            <Printer className="h-4 w-4" />
            Apri
          </a>
        </Button>
        <Button asChild variant="outline" className={RECEIPT_ACTION_CLASS}>
          <a href={receiptPdfDownloadHref(receiptId)}>
            <Download className="h-4 w-4" />
            Scarica
          </a>
        </Button>
        {/* Compare solo dove il browser condivide file (iPad, iPhone), e lì
            è l'azione principale */}
        <ShareReceiptButton
          receiptId={receiptId}
          receiptNumber={receiptNumber}
          athleteName={athleteName}
          buttonVariant={canShareFiles ? "default" : "outline"}
          className={RECEIPT_ACTION_CLASS}
          onShared={reload}
        />
        <Button
          variant={canShareFiles ? "outline" : "default"}
          // Senza «Condividi» i tasti sono tre: questo prende tutta la riga
          className={cn(
            RECEIPT_ACTION_CLASS,
            !canShareFiles && RECEIPT_ACTION_LAST_ODD_CLASS,
          )}
          onClick={send}
          disabled={sending || blocker !== null || email === null}
        >
          {sending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : sent ? (
            <RefreshCw className="h-4 w-4" />
          ) : (
            <Mail className="h-4 w-4" />
          )}
          <span className="truncate">
            {sending ? "Invio…" : email ? sendButtonLabel(email) : "Invia per email"}
          </span>
        </Button>
      </ReceiptActionsGrid>

      {/* Vale per tutte, non solo per quelle senza email: una ricevuta
          stampata e data allo sportello è consegnata, e il gestionale non
          può saperlo da solo */}
      {status !== "CANCELLED" ? (
        <Button
          variant="ghost"
          size="sm"
          className="min-h-11 w-full text-muted-foreground"
          onClick={() => setHandOpen(true)}
        >
          <HandCoins className="h-4 w-4" />
          Consegnata a mano
        </Button>
      ) : null}

      <AlertDialog open={handOpen} onOpenChange={setHandOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Hai consegnato la ricevuta n. {receiptNumber} a mano?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Resta scritto che è uscita dal gestionale oggi, e la ricevuta
              esce dall&apos;elenco di quelle da consegnare. Il documento non
              cambia.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={marking}>Annulla</AlertDialogCancel>
            <AlertDialogAction onClick={markByHand} disabled={marking}>
              {marking ? "Salvataggio…" : "Sì, consegnata"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
