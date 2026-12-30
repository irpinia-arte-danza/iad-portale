import type { ReactNode } from "react"
import Link from "next/link"
import { X } from "lucide-react"

// Filtro che arriva da un link e non dalle tendine: va detto che è attivo e
// come toglierlo, altrimenti l'elenco sembra incompleto
export function LinkedFilterChip({
  icon,
  label,
  clearHref,
}: {
  icon?: ReactNode
  label: string
  clearHref: string
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-900 dark:text-amber-200">
        {icon}
        {label}
      </span>
      <Link
        href={clearHref}
        className="inline-flex min-h-11 items-center gap-1 text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
      >
        <X className="h-3.5 w-3.5" />
        Togli il filtro
      </Link>
    </div>
  )
}
