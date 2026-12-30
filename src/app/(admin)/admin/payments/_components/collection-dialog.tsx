"use client"

import { useEffect, type ReactNode } from "react"

import { DialogContent } from "@/components/ui/dialog"
import { useKeyboardViewport } from "@/lib/forms/use-keyboard-viewport"

// La finestra dell'incasso. Totale e tasto restano fissi in basso; con la
// tastiera a schermo aperta la finestra si stringe nello spazio che resta e
// il piede torna in fondo al modulo, così non copre il campo in cui si scrive.
export function CollectionDialogContent({ children }: { children: ReactNode }) {
  const keyboard = useKeyboardViewport()
  const open = keyboard !== null

  useEffect(() => {
    if (!open) return
    const field = document.activeElement
    if (field?.closest("[data-slot=dialog-content]")) {
      field.scrollIntoView({ block: "center" })
    }
  }, [open])

  return (
    <DialogContent
      data-keyboard={open ? "open" : undefined}
      // scroll-pb: un campo raggiunto col Tab non si ferma sotto il piede
      // transition-none: l'altezza deve cambiare subito, o lo scorrimento verso
      // il campo parte quando la finestra è ancora alta
      className="group/collection max-h-[90dvh] transition-none scroll-pb-32 sm:max-w-lg data-[keyboard=open]:scroll-pb-4"
      style={
        keyboard
          ? {
              top: keyboard.top + 8,
              maxHeight: keyboard.height - 16,
              translate: "-50% 0",
            }
          : undefined
      }
    >
      {children}
    </DialogContent>
  )
}

// -bottom-4 come il margine: annulla il bordo interno della finestra, dove
// altrimenti si vedrebbe scorrere il modulo
export function CollectionFooter({ children }: { children: ReactNode }) {
  return (
    <div className="sticky -bottom-4 z-10 -mx-4 -mb-4 space-y-2 border-t bg-popover px-4 py-3 group-data-[keyboard=open]/collection:static">
      {children}
    </div>
  )
}
