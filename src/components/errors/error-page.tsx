"use client"

import { usePathname } from "next/navigation"
import { useEffect } from "react"
import { CircleAlert, SearchX } from "lucide-react"

import { Button } from "@/components/ui/button"
import { areaHome } from "@/lib/auth/area-home"
import { logError } from "@/lib/logging/log-error"

// ─────────────────────────────────────────────────────────────────────────
// Le pagine di errore del portale, uguali in tutte le aree: cosa è successo
// in parole semplici, «Riprova» e la strada di casa. Niente dettagli
// tecnici: quelli vanno nei log (src/instrumentation.ts per il server).
//
// Il link alla home è un <a> e non un Link: dopo un errore si riparte da una
// pagina caricata da capo, non dallo stato che si è rotto.
// ─────────────────────────────────────────────────────────────────────────

function Shell({
  icon,
  title,
  text,
  onRetry,
}: {
  icon: React.ReactNode
  title: string
  text: string
  onRetry: () => void
}) {
  const home = areaHome(usePathname())

  return (
    <div
      role="alert"
      className="mx-auto flex min-h-[60vh] w-full max-w-md flex-col items-center justify-center gap-4 p-4 text-center"
    >
      {icon}
      <div className="space-y-2">
        <h1 className="text-xl font-semibold">{title}</h1>
        <p className="text-sm text-muted-foreground">{text}</p>
      </div>
      <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
        <Button type="button" className="min-h-11" onClick={onRetry}>
          Riprova
        </Button>
        <Button asChild variant="outline" className="min-h-11">
          <a href={home.href}>{home.label}</a>
        </Button>
      </div>
    </div>
  )
}

export function ErrorPage({
  error,
  retry,
}: {
  error: Error & { digest?: string }
  retry: () => void
}) {
  useEffect(() => {
    // Gli errori nati sul server sono già nei log del server, con lo stesso
    // digest: questo copre quelli nati nel browser
    logError("[pagina] errore", error, { digest: error.digest })
  }, [error])

  return (
    <Shell
      icon={<CircleAlert className="h-10 w-10 text-destructive" aria-hidden="true" />}
      title="Qualcosa non ha funzionato"
      text="Non è stato possibile mostrare questa pagina. Riprova; se succede ancora, torna fra qualche minuto."
      onRetry={retry}
    />
  )
}

export function NotFoundPage() {
  return (
    <Shell
      icon={<SearchX className="h-10 w-10 text-muted-foreground" aria-hidden="true" />}
      title="Pagina non trovata"
      text="L'indirizzo non esiste, oppure quello che cerchi non è più disponibile."
      onRetry={() => window.location.reload()}
    />
  )
}
