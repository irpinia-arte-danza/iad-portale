"use client"

import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"

import { Button } from "@/components/ui/button"

// ─────────────────────────────────────────────────────────────────────────
// L'elenco è vuoto perché si è cercato o filtrato, non perché non c'è niente.
//
// "Nessuna scadenza aperta" dopo una ricerca andata a vuoto si legge come
// "ha pagato tutto". Qui si dice sempre che cosa non è stato trovato, e si dà
// il tasto per tornare all'elenco intero.
// ─────────────────────────────────────────────────────────────────────────

export type ActiveFilter = {
  label: string
  // Il parametro dell'indirizzo che lo accende
  param: string
  // Dove senza il parametro l'elenco resta filtrato (Scadenze si apre su «In
  // ritardo»): il valore che lo toglie davvero
  clearedValue?: string
}

export function NoResults({
  search,
  filters = [],
}: {
  // Vuota se non si sta cercando
  search: string
  filters?: ActiveFilter[]
}) {
  const pathname = usePathname()
  const searchParams = useSearchParams()

  function hrefWithout(keys: string[]): string {
    const params = new URLSearchParams(searchParams.toString())
    for (const key of [...keys, "page"]) params.delete(key)
    for (const filter of filters) {
      if (filter.clearedValue && keys.includes(filter.param)) {
        params.set(filter.param, filter.clearedValue)
      }
    }
    const query = params.toString()
    return query ? `${pathname}?${query}` : pathname
  }

  const query = search.trim()
  const labels = filters.map((f) => f.label).join(" · ")

  return (
    <div className="rounded-lg border border-dashed p-8 text-center">
      <h3 className="text-sm font-medium break-words">
        Nessun risultato per «{query || labels}»
      </h3>
      {query ? (
        <p className="mt-1 text-xs text-muted-foreground">
          {labels
            ? `Con i filtri attivi: ${labels}.`
            : "Controlla com'è scritto, o prova con una parola sola."}
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {query ? (
          <Button asChild variant="outline" className="h-11">
            <Link href={hrefWithout(["search"])}>Cancella ricerca</Link>
          </Button>
        ) : null}
        {filters.length > 0 ? (
          <Button asChild variant="outline" className="h-11">
            <Link href={hrefWithout(filters.map((f) => f.param))}>
              Togli i filtri
            </Link>
          </Button>
        ) : null}
      </div>
    </div>
  )
}

// Lo stesso messaggio dentro un dialog, dove la ricerca è un campo e non un
// indirizzo
export function NoSearchMatch({
  query,
  onClear,
}: {
  query: string
  onClear: () => void
}) {
  return (
    <div className="flex flex-col items-center gap-2 px-3 py-4 text-center text-sm text-muted-foreground">
      <p className="max-w-full break-words">
        Nessun risultato per «{query.trim()}»
      </p>
      <Button type="button" variant="outline" className="h-11" onClick={onClear}>
        Cancella ricerca
      </Button>
    </div>
  )
}
