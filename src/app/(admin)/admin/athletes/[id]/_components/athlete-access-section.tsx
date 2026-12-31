import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import type { AccessStatus } from "@/lib/auth/access-status-types"

import { AccessStatusBadge } from "../../../_components/access/access-status-badge"
import { LoginEmailNotice } from "../../../_components/access/login-email-dialog"
import { SendAccessButton } from "../../../_components/access/send-access-button"

type Props = {
  athleteId: string
  status: AccessStatus
  // L'email con cui entra, solo se diversa da quella della scheda
  loginEmail: string | null
  email: string | null
}

// Compare solo sulle allieve maggiorenni senza genitori collegati: per tutte
// le altre l'accesso è quello del genitore, e questa sezione non ha senso.
// Il gesto è lo stesso della scheda genitore: badge di stato a sinistra,
// "Invia accesso" a destra.
export function AthleteAccessSection({
  athleteId,
  status,
  loginEmail,
  email,
}: Props) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Accesso all&apos;area riservata</CardTitle>
        <CardDescription>
          Maggiorenne e senza genitori collegati: l&apos;accesso è suo. Riceverà
          un link personale per scegliere la password e potrà consultare
          contributi, ricevute, presenze e orari.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center justify-between gap-3">
        <AccessStatusBadge status={status} />
        <SendAccessButton
          kind="ATHLETE"
          profileId={athleteId}
          status={status}
        />
        <LoginEmailNotice
          kind="ATHLETE"
          profileId={athleteId}
          loginEmail={loginEmail}
          email={email}
          active={status.kind === "ACTIVE"}
        />
      </CardContent>
    </Card>
  )
}
