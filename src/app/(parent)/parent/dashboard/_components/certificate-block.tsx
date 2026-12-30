import { Download } from "lucide-react"

import { CertStatusBadge } from "@/components/medical-certificates/cert-status-badge"
import { Button } from "@/components/ui/button"
import { documentHref } from "@/lib/documents/document-kinds"
import { classifyCert } from "@/lib/medical-certificates/certificate-status"
import { statusTone, TONE_SURFACE, TONE_TEXT } from "@/lib/status/tone"
import { formatDateShort } from "@/lib/utils/format"
import { cn } from "@/lib/utils"

type Props = {
  certificate: { id: string; expiryDate: Date; hasFile: boolean } | null
}

// Il certificato medico visto dalla famiglia: stato, scadenza e, se la
// segreteria ha allegato il file, «Scarica». Qui arriva solo di un'allieva di
// cui si vedono i dati personali, e la route /documenti lo ricontrolla.
// Mancante o scaduto è rosso, con scritto perché.
export function CertificateBlock({ certificate }: Props) {
  const expiryDate = certificate?.expiryDate ?? null
  const status = classifyCert(expiryDate)
  const tone = statusTone({ kind: "certificate", status })

  return (
    <div className={cn("space-y-2 rounded-md border p-3", TONE_SURFACE[tone])}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Certificato medico
        </h3>
        <CertStatusBadge status={status} />
      </div>
      {status === "missing" ? (
        <p className={cn("text-sm", TONE_TEXT[tone])}>
          Nessun certificato consegnato: senza certificato non può fare lezione. Portalo in
          segreteria appena lo hai.
        </p>
      ) : status === "expired" ? (
        <p className={cn("text-sm", TONE_TEXT[tone])}>
          Scaduto il {formatDateShort(new Date(expiryDate!))}: senza certificato valido non può
          fare lezione. Serve il rinnovo dal medico.
        </p>
      ) : status === "expiring" ? (
        <p className={cn("text-sm", TONE_TEXT[tone])}>
          Scade il {formatDateShort(new Date(expiryDate!))}: prenota la visita per il rinnovo.
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          Valido fino al {formatDateShort(new Date(expiryDate!))}.
        </p>
      )}
      {certificate?.hasFile ? (
        <Button asChild variant="outline" className="min-h-11 w-full">
          <a href={documentHref("certificati", certificate.id)} target="_blank" rel="noopener">
            <Download className="mr-2 h-4 w-4" />
            Scarica il certificato
          </a>
        </Button>
      ) : null}
    </div>
  )
}
