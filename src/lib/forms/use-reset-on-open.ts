import { useEffect, useRef } from "react"
import type { FieldValues, UseFormReset } from "react-hook-form"

// Per i moduli che restano montati quando il riquadro si chiude: a ogni
// apertura ripartono dai dati di adesso. Senza, chi esce senza salvare e
// riapre ritrova quello che aveva scartato.
export function useResetOnOpen<T extends FieldValues>(
  reset: UseFormReset<T>,
  open: boolean,
  values: Parameters<UseFormReset<T>>[0],
) {
  const latest = useRef(values)
  useEffect(() => {
    latest.current = values
  })
  useEffect(() => {
    if (open) reset(latest.current)
  }, [open, reset])
}
