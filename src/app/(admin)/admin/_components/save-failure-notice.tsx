import { ExternalLink } from "lucide-react"

export type SaveFailure = {
  message: string
  link?: { href: string; label: string }
}

// L'esito resta scritto nel modulo, accanto al tasto. Il link apre un'altra
// scheda: qui i dati scritti restano.
export function SaveFailureNotice({ failure }: { failure: SaveFailure | null }) {
  if (!failure) return null
  return (
    <div
      role="alert"
      className="space-y-1 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
    >
      <p>{failure.message}</p>
      {failure.link ? (
        <a
          href={failure.link.href}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center gap-1.5 font-medium underline underline-offset-4"
        >
          {failure.link.label}
          <ExternalLink className="h-4 w-4" />
        </a>
      ) : null}
    </div>
  )
}
