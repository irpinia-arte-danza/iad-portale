import { AlertTriangle, CheckCircle2, Paperclip, ShieldAlert } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import type { CertStatus } from "@/lib/medical-certificates/certificate-status"
import { statusTone, TONE_BADGE } from "@/lib/status/tone"
import { cn } from "@/lib/utils"

export const CERT_FILE_MISSING_LABEL = "Senza file"

// Il certificato vale e il file è facoltativo per scelta: lo dice e basta,
// senza ambra, che resta per ciò che è da sistemare
export function CertFileMissingBadge() {
  return (
    <Badge variant="outline" className="gap-1 text-muted-foreground">
      <Paperclip className="h-3 w-3" />
      {CERT_FILE_MISSING_LABEL}
    </Badge>
  )
}

// Badge stato certificato, usato ovunque: riepilogo certificati, lista
// allieve, scheda. Il colore lo decide statusTone — mancante e scaduto
// bloccano la lezione, quindi sono rossi dappertutto, senza eccezioni per
// pagina.
export function CertStatusBadge({ status }: { status: CertStatus }) {
  const tone = statusTone({ kind: "certificate", status })

  if (status === "valid") {
    return (
      <Badge variant="outline" className="gap-1">
        <CheckCircle2 className="h-3 w-3" />
        Valido
      </Badge>
    )
  }

  return (
    <Badge variant="outline" className={cn("gap-1", TONE_BADGE[tone])}>
      {status === "expiring" ? (
        <AlertTriangle className="h-3 w-3" />
      ) : (
        <ShieldAlert className="h-3 w-3" />
      )}
      {status === "expiring"
        ? "In scadenza"
        : status === "expired"
          ? "Scaduto"
          : "Mancante"}
    </Badge>
  )
}
