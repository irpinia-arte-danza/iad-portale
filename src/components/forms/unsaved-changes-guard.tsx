"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  confirmLeaving,
  leavingHref,
  registerLeaveGuard,
} from "@/lib/forms/leave-guard"

// Con modifiche non salvate chiede conferma prima di uscire: link, tasto
// Indietro (o lo scorrimento dal bordo su iPad), ricerca in alto, Esci. Una
// per pagina. La chiusura della scheda resta a useBeforeUnloadGuard.
export function UnsavedChangesGuard({ dirty }: { dirty: boolean }) {
  const router = useRouter()
  const [proceed, setProceed] = useState<(() => void) | null>(null)
  // Un passo in più nella cronologia, con lo stesso indirizzo: Indietro toglie
  // quello e la pagina resta aperta mentre si chiede
  const extraStep = useRef(false)
  const leaving = useRef(false)

  useEffect(() => {
    if (!dirty) return

    const ask = (go: () => void) => setProceed(() => go)
    const unregister = registerLeaveGuard(ask)

    if (!extraStep.current) {
      window.history.pushState(window.history.state, "", window.location.href)
      extraStep.current = true
    }

    function onClick(event: MouseEvent) {
      const link =
        event.target instanceof Element ? event.target.closest("a[href]") : null
      if (!(link instanceof HTMLAnchorElement)) return
      const href = leavingHref(
        {
          href: link.href,
          target: link.target,
          download: link.hasAttribute("download"),
        },
        event,
        window.location.href,
      )
      if (href === null) return
      // Solo preventDefault: Link di Next si ferma da sé, e il menu che
      // conteneva il link si chiude comunque
      event.preventDefault()
      // replace: prende il posto del passo in più
      ask(() => router.replace(href))
    }
    window.addEventListener("click", onClick, true)

    return () => {
      unregister()
      window.removeEventListener("click", onClick, true)
    }
  }, [dirty, router])

  useEffect(() => {
    function onPopState() {
      if (leaving.current || !extraStep.current) return
      if (!dirty) {
        // Già salvato: il passo in più non deve chiedere un secondo Indietro
        extraStep.current = false
        window.history.back()
        return
      }
      window.history.pushState(window.history.state, "", window.location.href)
      setProceed(() => () => {
        leaving.current = true
        window.history.go(-2)
      })
    }
    window.addEventListener("popstate", onPopState)
    return () => window.removeEventListener("popstate", onPopState)
  }, [dirty])

  return (
    <AlertDialog
      open={proceed !== null}
      onOpenChange={(open) => {
        if (!open) setProceed(null)
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Uscire senza salvare?</AlertDialogTitle>
          <AlertDialogDescription>
            Ci sono modifiche non salvate: se esci si perdono.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Resta qui</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              confirmLeaving()
              proceed?.()
            }}
          >
            Esci senza salvare
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
