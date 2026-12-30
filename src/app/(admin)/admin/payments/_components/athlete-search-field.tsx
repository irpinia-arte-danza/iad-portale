"use client"

import { useState } from "react"
import type { AthleteStatus } from "@prisma/client"

import { NoSearchMatch } from "@/components/lists/no-results"
import { Button } from "@/components/ui/button"
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import {
  MAX_SEARCH_RESULTS,
  MIN_SEARCH_LENGTH,
  isSearchable,
  matchesName,
} from "@/lib/search/person-search"
import { listName } from "@/lib/utils/person-name"

type AthleteOption = {
  id: string
  firstName: string
  lastName: string
  status: AthleteStatus
}

// L'allieva dell'incasso: si cerca per nome, con la regola di tutti gli
// elenchi. Le allieve sono già nella pagina, quindi si cerca nel browser.
//
// I risultati stanno nel modulo e non in un pannello a parte: dentro un
// dialog un popover non si scorre col dito.
export function AthleteSearchField({
  athletes,
  value,
  onChange,
  disabled,
}: {
  athletes: AthleteOption[]
  value: string
  onChange: (athleteId: string) => void
  disabled: boolean
}) {
  const [query, setQuery] = useState("")
  const selected = athletes.find((a) => a.id === value)

  if (selected) {
    return (
      <div className="flex min-h-11 items-center justify-between gap-3 rounded-md border px-3">
        <span className="min-w-0 truncate text-sm font-medium">
          {listName(selected)}
        </span>
        <Button
          type="button"
          variant="ghost"
          className="h-11 shrink-0"
          disabled={disabled}
          onClick={() => {
            setQuery("")
            onChange("")
          }}
        >
          Cambia
        </Button>
      </div>
    )
  }

  const hits = isSearchable(query)
    ? athletes.filter((a) => matchesName(listName(a), query))
    : []

  return (
    <Command shouldFilter={false} className="h-auto rounded-md border">
      <CommandInput
        value={query}
        onValueChange={setQuery}
        placeholder="Cerca per nome o cognome"
        aria-label="Cerca allieva"
      />
      <CommandList>
        {!isSearchable(query) ? (
          <p className="px-3 py-3 text-xs text-muted-foreground">
            Scrivi almeno {MIN_SEARCH_LENGTH} lettere del nome o del cognome.
          </p>
        ) : hits.length === 0 ? (
          <NoSearchMatch query={query} onClear={() => setQuery("")} />
        ) : (
          <CommandGroup>
            {hits.slice(0, MAX_SEARCH_RESULTS).map((a) => (
              <CommandItem
                key={a.id}
                value={a.id}
                className="min-h-11 justify-between gap-3"
                onSelect={() => onChange(a.id)}
              >
                <span className="min-w-0 truncate">{listName(a)}</span>
                {a.status === "WITHDRAWN" ? (
                  <span className="shrink-0 text-xs text-muted-foreground">
                    Ritirata
                  </span>
                ) : null}
              </CommandItem>
            ))}
            {hits.length > MAX_SEARCH_RESULTS ? (
              <p className="px-2 py-2 text-xs text-muted-foreground">
                Altre {hits.length - MAX_SEARCH_RESULTS}: continua a scrivere.
              </p>
            ) : null}
          </CommandGroup>
        )}
      </CommandList>
    </Command>
  )
}
