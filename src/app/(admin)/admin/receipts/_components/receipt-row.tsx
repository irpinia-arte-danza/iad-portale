"use client"

import Link from "next/link"
import {
  HelpCircle,
  MoreHorizontal,
  Printer,
  Send,
  UserCircle,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { receiptPdfHref } from "@/lib/receipts/types"
import { TONE_BADGE } from "@/lib/status/tone"
import { formatDateShort, formatEuro } from "@/lib/utils/format"
import { cn } from "@/lib/utils"

import type { ReceiptListRow } from "../queries"

// ─────────────────────────────────────────────────────────────────────────
// Una ricevuta per riga, con aree fisse come in Scadenze (#38).
//
// Prima erano quattro icone da 20 px senza testo, e quella dell'email
// cambiava forma dopo l'invio: su iPad si toccava quella accanto. Adesso c'è
// un tasto "Consegna" che si legge, e il resto sta nel menu.
// ─────────────────────────────────────────────────────────────────────────

const GRID = cn(
  "grid items-center gap-x-3 gap-y-2",
  // Telefono: card
  "grid-cols-[auto_minmax(0,1fr)_auto]",
  "[grid-template-areas:'sel_numero_importo'_'vuoto_allieva_allieva'_'vuoto_pagante_pagante'_'vuoto_stato_stato'_'azioni_azioni_azioni']",
  // Tablet: tre righe, azioni a destra
  "md:grid-cols-[auto_minmax(0,1fr)_auto_auto]",
  "md:[grid-template-areas:'sel_numero_importo_azioni'_'sel_allieva_allieva_azioni'_'sel_pagante_stato_azioni']",
  // Da 1024: due righe, allieva sopra pagante. Su una riga sola, col menu
  // aperto, ai nomi restavano 47 px (125 su iPad orizzontale)
  "lg:grid-cols-[auto_10rem_minmax(0,1fr)_auto_auto]",
  "lg:[grid-template-areas:'sel_numero_allieva_stato_azioni'_'sel_importo_pagante_stato_azioni']",
  // Da 1280: una riga
  "xl:grid-cols-[auto_minmax(0,10rem)_minmax(0,1fr)_minmax(0,1fr)_auto_auto_auto]",
  "xl:[grid-template-areas:'sel_numero_allieva_pagante_importo_stato_azioni']",
)

// Col dito 44 px di altezza, il minimo del progetto
const EMAIL_LINK_CLASS =
  "inline-flex items-center underline underline-offset-2 pointer-coarse:min-h-11"

interface ReceiptRowProps {
  receipt: ReceiptListRow
  showYear: boolean
  selected: boolean
  onSelectedChange: (checked: boolean) => void
  onConsegna: () => void
  onAnnulla: () => void
}

export function ReceiptRow({
  receipt: r,
  showYear,
  selected,
  onSelectedChange,
  onConsegna,
  onAnnulla,
}: ReceiptRowProps) {
  const cancelled = r.delivery.cancelled
  const noEmail = !cancelled && r.recipient.email === null
  const profileHref = r.recipient.profileHref

  return (
    <li
      data-state={selected ? "selected" : undefined}
      className={cn(
        GRID,
        "border-b px-3 py-3 last:border-b-0 data-[state=selected]:bg-muted/50",
        cancelled && "opacity-70",
      )}
    >
      <div className="[grid-area:sel] self-start md:self-center">
        {/* La checkbox c'è anche sulle ricevute senza email: si selezionano,
            e la barra dice quante verranno saltate */}
        <Checkbox
          checked={selected}
          onCheckedChange={(c) => onSelectedChange(c === true)}
          aria-label={`Seleziona la ricevuta ${r.receiptNumber}`}
          className="size-5"
          disabled={cancelled}
        />
      </div>

      <div className="min-w-0 [grid-area:numero]">
        {/* Il numero è il nome di questa entità: è l'unico link della riga */}
        <Link
          href={receiptPdfHref(r.id)}
          target="_blank"
          rel="noopener noreferrer"
          className="block truncate font-mono text-sm hover:underline"
        >
          {r.receiptNumber}
        </Link>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-xs text-muted-foreground">
          {formatDateShort(r.issueDate)}
          {showYear ? (
            <Badge variant="secondary" className="font-sans font-normal">
              Anno {r.issueDate.getUTCFullYear()}
            </Badge>
          ) : null}
        </p>
      </div>

      <div className="min-w-0 [grid-area:allieva]">
        <p className="truncate text-sm">{r.athleteListName ?? "—"}</p>
      </div>

      <div className="min-w-0 [grid-area:pagante]">
        <p className="truncate text-sm text-muted-foreground">
          {r.payerListName ?? "—"}
        </p>
        {noEmail ? (
          <p className="truncate text-xs text-muted-foreground">
            <Badge variant="secondary" className="mr-1 font-normal">
              Senza email
            </Badge>
            {/* Aggiunta l'email alla scheda del pagante, la ricevuta si invia */}
            {profileHref ? (
              <Link href={profileHref} className={EMAIL_LINK_CLASS}>
                Aggiungi email
              </Link>
            ) : (
              "da dare a mano"
            )}
          </p>
        ) : r.delivery.bounced &&
          profileHref &&
          r.emailState.bounced?.recipient === r.recipient.email ? (
          <p className="text-xs text-muted-foreground">
            <Link href={profileHref} className={EMAIL_LINK_CLASS}>
              Correggi email
            </Link>
          </p>
        ) : null}
      </div>

      <div className="[grid-area:importo] md:text-right lg:text-left xl:text-right">
        <p className="font-mono text-sm">
          {r.amountCents !== null ? formatEuro(r.amountCents) : "—"}
        </p>
      </div>

      <div className="[grid-area:stato] md:text-right">
        <Badge
          variant="outline"
          className={cn(
            "font-normal",
            TONE_BADGE[r.deliveryLabel.tone],
            // Annullata: resta grigia, non è uno stato da sistemare
            cancelled && "text-muted-foreground",
          )}
        >
          {r.deliveryLabel.text}
        </Badge>
      </div>

      <div className="flex flex-col gap-2 [grid-area:azioni] sm:flex-row md:justify-end">
        {!cancelled ? (
          <Button size="sm" className="h-11 md:h-9" onClick={onConsegna}>
            <Send className="h-4 w-4" />
            Consegna
          </Button>
        ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            {/* La misura la decide la variante: 44 col dito, 32 col mouse */}
            <Button variant="ghost" size="icon" aria-label="Altre azioni">
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem asChild>
              <a
                href={receiptPdfHref(r.id)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Printer className="h-4 w-4" />
                Stampa
              </a>
            </DropdownMenuItem>
            {!cancelled ? (
              // "Come si annulla" e non "Annulla ricevuta": la voce non
              // annulla niente, spiega che si storna il pagamento. Un nome
              // che promette un'azione che non fa è peggio di nessun nome.
              <DropdownMenuItem onSelect={onAnnulla}>
                <HelpCircle className="h-4 w-4" />
                Come si annulla
              </DropdownMenuItem>
            ) : null}
            {r.payment?.athleteId ? (
              <DropdownMenuItem asChild>
                <Link href={`/admin/athletes/${r.payment.athleteId}?tab=contributi`}>
                  <UserCircle className="h-4 w-4" />
                  Apri scheda allieva
                </Link>
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  )
}
