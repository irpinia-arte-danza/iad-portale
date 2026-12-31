"use client"

import { useEffect, useRef, useState } from "react"
import {
  useFormState,
  type Control,
  type FieldErrors,
  type FieldValues,
} from "react-hook-form"
import { toast } from "sonner"

// ─────────────────────────────────────────────────────────────────────────
// Un errore dentro una sezione chiusa non si vede: si preme «Salva» e non
// succede niente. Due pezzi, da usare insieme:
//
//  - useSectionWithErrors: lo stato aperto/chiuso di una sezione, che a ogni
//    invio rifiutato si apre se contiene un campo sbagliato;
//  - useFormErrorGuide: il messaggio e il cursore sul primo campo sbagliato,
//    nell'ordine in cui si legge la pagina.
//
//   const { formRef, onInvalid } = useFormErrorGuide(form.control)
//   <form ref={formRef} onSubmit={form.handleSubmit(onSubmit, onInvalid)}>
//
// Il form va creato con shouldFocusError: false. React Hook Form segue
// l'ordine di registrazione e non trova i campi delle sezioni chiuse, che
// non sono nella pagina.
// ─────────────────────────────────────────────────────────────────────────

export const FORM_ERRORS_MESSAGE = "Controlla i campi segnati"

export function hasErrorIn(errors: FieldErrors, fields: readonly string[]): boolean {
  return fields.some((field) => field in errors)
}

export function useSectionWithErrors<T extends FieldValues>(
  control: Control<T>,
  fields: readonly string[],
  defaultOpen = false,
): [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState(defaultOpen)
  const { errors, submitCount } = useFormState({ control })
  const [seenSubmit, setSeenSubmit] = useState(submitCount)

  // Solo al momento dell'invio: dopo, la sezione si può richiudere
  if (submitCount !== seenSubmit) {
    setSeenSubmit(submitCount)
    if (hasErrorIn(errors, fields)) setOpen(true)
  }

  return [open, setOpen]
}

export function useFormErrorGuide<T extends FieldValues>(control: Control<T>) {
  const formRef = useRef<HTMLFormElement>(null)
  const rejected = useRef(false)
  const { submitCount } = useFormState({ control })

  useEffect(() => {
    if (!rejected.current) return
    rejected.current = false
    // Al disegno dopo: la sezione appena aperta deve avere i suoi campi
    const frame = requestAnimationFrame(() => {
      formRef.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus()
    })
    return () => cancelAnimationFrame(frame)
  }, [submitCount])

  function onInvalid() {
    rejected.current = true
    toast.error(FORM_ERRORS_MESSAGE)
  }

  return { formRef, onInvalid }
}
