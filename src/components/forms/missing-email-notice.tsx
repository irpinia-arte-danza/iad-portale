import { AlertTriangle } from "lucide-react"

// Un genitore senza email si può salvare, ma va detto che cosa non avrà
export function MissingEmailNotice({
  email,
}: {
  email: string | null | undefined
}) {
  if (email?.trim()) return null
  return (
    <p className="flex items-start gap-2 text-xs text-status-fix">
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
      Senza email non riceve ricevute né accesso
    </p>
  )
}
