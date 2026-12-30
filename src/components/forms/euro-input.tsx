"use client"

import * as React from "react"

import { Input } from "@/components/ui/input"
import {
  cleanEuroText,
  formatEuroText,
  parseEuroText,
} from "@/lib/utils/euro-input"

type Props = Omit<
  React.ComponentProps<typeof Input>,
  "type" | "inputMode" | "value" | "defaultValue" | "onChange"
> & {
  // In euro, come nei moduli. undefined o null = campo vuoto
  value: number | null | undefined
  onValueChange: (eur: number | undefined) => void
  // Dove zero vuol dire «non ancora scritto», il campo resta vuoto
  blankZero?: boolean
}

// L'unico campo per gli importi. Testo e non type="number": lì la virgola su
// iPad poteva azzerare quello che si era scritto. Accetta "12,50" e "12.50",
// e uscendo dal campo mostra sempre due decimali.
export function EuroInput({
  value,
  onValueChange,
  blankZero = false,
  onBlur,
  ...props
}: Props) {
  // Quello che si sta scrivendo; null quando il campo segue il valore
  const [draft, setDraft] = React.useState<string | null>(null)

  // Il valore può cambiare da fuori mentre si scrive («Riporta a 40 €»): in
  // quel caso vince il valore
  const draftIsCurrent =
    draft !== null && (parseEuroText(draft) ?? 0) === (value ?? 0)
  const shown = draftIsCurrent
    ? draft
    : blankZero && !value
      ? ""
      : formatEuroText(value)

  return (
    <Input
      autoComplete="off"
      {...props}
      type="text"
      inputMode="decimal"
      value={shown}
      onChange={(event) => {
        const text = cleanEuroText(event.target.value)
        const eur = parseEuroText(text)
        if (eur === null) return
        setDraft(text)
        onValueChange(eur)
      }}
      onBlur={(event) => {
        setDraft(null)
        onBlur?.(event)
      }}
    />
  )
}
