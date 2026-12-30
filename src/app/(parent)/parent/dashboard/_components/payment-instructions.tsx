"use client"

import * as React from "react"
import { Check, Copy } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { logError } from "@/lib/logging/log-error"
import type { PaymentReference } from "@/lib/portal/home-payments"
import { formatEuro } from "@/lib/utils/format"

// ─────────────────────────────────────────────────────────────────────────
// «Come pagare»: intestatario, IBAN e causale, ognuno con il suo tasto
// Copia. La causale la compone il portale (payment-reference.ts), così
// Giuseppina riconosce il bonifico senza cercare. Tutto a una colonna, tasti
// alti 44 px a tutta larghezza: si usa con una mano, dal telefono.
// ─────────────────────────────────────────────────────────────────────────

const INTRO =
  "Con un bonifico, copiando i dati qui sotto nell'app della banca, oppure in contanti in sala."

type Props = {
  accountHolder: string
  // Già con gli spazi ogni quattro (prettyIban): si legge e si ricopia
  ibanPretty: string
  // Senza spazi: è quello che va incollato nell'app della banca
  ibanElectronic: string
  // Solo le rate in ritardo e dei prossimi 30 giorni, ognuna con l'importo.
  // Nessuna: il blocco è chiuso, da aprire
  references: PaymentReference[]
}

export function PaymentInstructions({
  accountHolder,
  ibanPretty,
  ibanElectronic,
  references,
}: Props) {
  const details = (
    <>
      <CopyBlock label="Intestatario" value={accountHolder} copyValue={accountHolder} />
      <CopyBlock label="IBAN" value={ibanPretty} copyValue={ibanElectronic} mono />
      {references.length === 0 ? (
        <p className="text-sm">
          Nella causale scrivi nome e cognome di chi frequenta e il mese che paghi.
        </p>
      ) : null}
      {references.length > 1 ? (
        <p className="text-sm">
          Un bonifico per ogni causale, con l&apos;importo scritto accanto.
        </p>
      ) : null}
      {references.map((r) => (
        <CopyBlock
          key={r.key}
          label={references.length > 1 ? `Causale per ${r.athleteName}` : "Causale"}
          value={r.reference}
          copyValue={r.reference}
          amountCents={r.amountCents}
        />
      ))}
      <p className="text-sm text-muted-foreground">
        <strong className="font-medium text-foreground">Oppure in contanti in sala</strong>: la
        ricevuta la trovi qui appena la segreteria la registra.
      </p>
    </>
  )

  // Niente in scadenza: chiuso, ma sempre lì (stesso stile di «Prossime rate»)
  if (references.length === 0) {
    return (
      <details className="group rounded-lg border bg-card">
        <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 px-4 py-3 text-sm font-medium">
          <span>Come pagare</span>
          <span className="text-xs text-muted-foreground transition group-open:rotate-180">
            ▾
          </span>
        </summary>
        <div className="space-y-4 border-t px-4 py-4">
          <p className="text-sm text-muted-foreground">{INTRO}</p>
          {details}
        </div>
      </details>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Come pagare</CardTitle>
        <CardDescription>{INTRO}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">{details}</CardContent>
    </Card>
  )
}

function CopyBlock({
  label,
  value,
  copyValue,
  amountCents,
  mono = false,
}: {
  label: string
  value: string
  copyValue: string
  amountCents?: number
  mono?: boolean
}) {
  const [copied, setCopied] = React.useState(false)

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(copyValue)
      setCopied(true)
      toast.success(`${label} copiato`)
      setTimeout(() => setCopied(false), 2000)
    } catch (error) {
      logError("[portale] copia negli appunti", error)
      toast.error("Copia non riuscita: tieni premuto sul testo e copia a mano")
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {label}
        </p>
        {amountCents !== undefined ? (
          <p className="shrink-0 font-mono text-sm font-semibold tabular-nums">
            {formatEuro(amountCents)}
          </p>
        ) : null}
      </div>
      <p
        className={
          mono
            ? "rounded-md bg-muted px-3 py-2 font-mono text-sm tabular-nums break-all select-all"
            : "rounded-md bg-muted px-3 py-2 text-sm break-words select-all"
        }
      >
        {value}
      </p>
      <Button
        type="button"
        variant="outline"
        className="min-h-11 w-full"
        onClick={onCopy}
        aria-label={`Copia ${label.toLowerCase()}`}
      >
        {copied ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
        {copied ? "Copiato" : `Copia ${label.toLowerCase()}`}
      </Button>
    </div>
  )
}
