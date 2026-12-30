"use client"

import * as React from "react"
import { AlertDialog as AlertDialogPrimitive } from "radix-ui"

import { Button } from "@/components/ui/button"

// ─────────────────────────────────────────────────────────────────────────
// Un tocco fuori non cancella un modulo.
//
// Vive dentro DialogContent, SheetContent e AlertDialogContent: ogni modulo
// aperto in un riquadro o in un pannello è protetto senza fare niente. Il
// modulo dice solo se ha modifiche: chi usa <Form> lo dice da sé, chi tiene i
// campi in useState chiama useUnsavedChanges(…).
//
// Sfondo, Esc e X chiedono conferma. «Annulla» e il salvataggio riuscito
// chiudono direttamente: sono gesti voluti.
// ─────────────────────────────────────────────────────────────────────────

type HasChanges = () => boolean
type Register = (hasChanges: HasChanges) => () => void

const RegisterContext = React.createContext<Register | null>(null)

// Si chiede al momento di chiudere, non a ogni tasto premuto
export function useReportChanges(hasChanges: HasChanges) {
  const register = React.useContext(RegisterContext)
  const latest = React.useRef(hasChanges)
  React.useEffect(() => {
    latest.current = hasChanges
  })
  React.useEffect(() => register?.(() => latest.current()), [register])
}

export function useUnsavedChanges(dirty: boolean) {
  useReportChanges(() => dirty)
}

// Per i campi tenuti nello stesso componente che apre il riquadro: lì il
// contesto del riquadro non c'è ancora, quindi va messo fra i suoi figli
export function UnsavedChanges({ when }: { when: boolean }) {
  useUnsavedChanges(when)
  return null
}

type OutsideEvent = CustomEvent<{ originalEvent: PointerEvent }>

type Handlers = {
  onEscapeKeyDown?: (event: KeyboardEvent) => void
  onPointerDownOutside?: (event: OutsideEvent) => void
}

// `closeButton` è il tasto di chiusura nascosto del riquadro: premerlo è
// l'unico modo di chiudere sia i riquadri comandati da fuori sia quelli con
// Trigger
export function useUnsavedDialogGuard({
  onEscapeKeyDown,
  onPointerDownOutside,
}: Handlers) {
  const [forms] = React.useState(() => new Set<HasChanges>())
  const [closeButton, setCloseButton] =
    React.useState<HTMLButtonElement | null>(null)
  const [asking, setAsking] = React.useState(false)

  const register = React.useCallback<Register>(
    (hasChanges) => {
      forms.add(hasChanges)
      return () => {
        forms.delete(hasChanges)
      }
    },
    [forms],
  )

  function hold(event: { preventDefault: () => void; defaultPrevented: boolean }) {
    if (event.defaultPrevented) return
    if (![...forms].some((hasChanges) => hasChanges())) return
    event.preventDefault()
    setAsking(true)
  }

  return {
    register,
    setCloseButton,
    leave: () => closeButton?.click(),
    asking,
    setAsking,
    onCloseClick: (event: React.MouseEvent) => hold(event),
    onEscapeKeyDown: (event: KeyboardEvent) => {
      onEscapeKeyDown?.(event)
      hold(event)
    },
    onPointerDownOutside: (event: OutsideEvent) => {
      onPointerDownOutside?.(event)
      // Chiudere un avviso in alto non è uscire dal modulo
      const target = event.detail.originalEvent.target
      if (target instanceof Element && target.closest("[data-sonner-toaster]")) {
        event.preventDefault()
      }
      hold(event)
    },
  }
}

export function UnsavedDialogScope({
  register,
  asking,
  onAskingChange,
  onLeave,
  children,
}: {
  register: Register
  asking: boolean
  onAskingChange: (asking: boolean) => void
  onLeave: () => void
  children: React.ReactNode
}) {
  return (
    <RegisterContext.Provider value={register}>
      {children}
      <AlertDialogPrimitive.Root open={asking} onOpenChange={onAskingChange}>
        <AlertDialogPrimitive.Portal>
          <AlertDialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/40" />
          <AlertDialogPrimitive.Content
            data-slot="unsaved-changes"
            className="fixed top-1/2 left-1/2 z-50 grid w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl bg-popover p-4 text-popover-foreground ring-1 ring-foreground/10 outline-none"
          >
            <div className="space-y-1.5">
              <AlertDialogPrimitive.Title className="font-heading text-base font-medium">
                Hai modifiche non salvate
              </AlertDialogPrimitive.Title>
              <AlertDialogPrimitive.Description className="text-sm text-muted-foreground">
                Se esci adesso, quello che hai scritto si perde.
              </AlertDialogPrimitive.Description>
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="destructive"
                className="min-h-11"
                onClick={() => {
                  onAskingChange(false)
                  onLeave()
                }}
              >
                Esci senza salvare
              </Button>
              <AlertDialogPrimitive.Cancel asChild>
                <Button type="button" className="min-h-11">
                  Continua a scrivere
                </Button>
              </AlertDialogPrimitive.Cancel>
            </div>
          </AlertDialogPrimitive.Content>
        </AlertDialogPrimitive.Portal>
      </AlertDialogPrimitive.Root>
    </RegisterContext.Provider>
  )
}
