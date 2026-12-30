import { Download } from "lucide-react"

import { CardStatusBadge } from "@/components/affiliations/card-status-badge"
import { Button } from "@/components/ui/button"
import { classifyCard } from "@/lib/affiliations/card-status"
import { documentHref } from "@/lib/documents/document-kinds"
import { statusTone, TONE_SURFACE, TONE_TEXT } from "@/lib/status/tone"
import { formatDateShort } from "@/lib/utils/format"
import { cn } from "@/lib/utils"

type Props = {
  card: {
    id: string
    entity: string
    cardNumber: string | null
    cardType: string | null
    cardYear: number
    expiryDate: Date | null
    hasFile: boolean
  } | null
}

// La tessera dell'ente vista dalla famiglia. È anche la copertura
// assicurativa: se manca o è scaduta, il genitore deve vederlo da solo, in
// rosso, perché senza copertura la lezione non si fa. Il PDF si apre da un
// link vero (/documenti), che ricontrolla chi è.
export function AthleteCardBlock({ card }: Props) {
  const status = classifyCard(card?.expiryDate ?? null)
  const tone = statusTone({ kind: "card", status })

  return (
    <div className={cn("space-y-2 rounded-md border p-3", TONE_SURFACE[tone])}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Tessera e assicurazione
        </h3>
        <CardStatusBadge status={status} />
      </div>
      {!card ? (
        <p className={cn("text-sm", TONE_TEXT[tone])}>
          Nessuna tessera registrata: senza tessera non c&apos;è assicurazione e non può fare
          lezione. La prepara la segreteria: se il tesseramento è già stato fatto, arriverà qui.
        </p>
      ) : (
        <>
          <p className="text-sm font-medium">
            {card.entity} n. {card.cardNumber ?? "—"}
            {card.cardType ? ` ${card.cardType}` : ""}
          </p>
          <p className="text-xs text-muted-foreground">
            Anno sociale {card.cardYear}
            {card.expiryDate
              ? ` · scade il ${formatDateShort(new Date(card.expiryDate))}`
              : ""}
          </p>
          {status === "expired" ? (
            <p className={cn("text-sm", TONE_TEXT[tone])}>
              Tessera scaduta: senza assicurazione non può fare lezione. Chiedi in segreteria
              il rinnovo.
            </p>
          ) : null}
          {card.hasFile ? (
            <Button asChild variant="outline" className="min-h-11 w-full">
              <a href={documentHref("tessere", card.id)} target="_blank" rel="noopener">
                <Download className="mr-2 h-4 w-4" />
                Scarica la tessera
              </a>
            </Button>
          ) : null}
        </>
      )}
    </div>
  )
}
