"use client"

import { useCallback, useState } from "react"

// ─────────────────────────────────────────────────────────────────────────
// «In attesa» di una server action. Si usa come useTransition:
//
//   const [isPending, startAction] = useActionPending()
//   startAction(async () => { const result = await callAction(…) … })
//
// Perché non useTransition: Next mette ogni server action nello stato del
// router, dentro la stessa transizione, e finché la richiesta è appesa React
// non chiude nemmeno la nostra. Dopo il timeout di callAction il messaggio
// compariva ma isPending restava true: tasto spento per sempre (misurato con
// Next 16.3 e una richiesta senza risposta). Uno stato normale si spegne
// quando finisce la funzione.
//
// Un errore non previsto (compresi redirect() e notFound(), che callAction
// lascia passare) si rilancia durante il disegno: arriva alla pagina di
// errore o al router, come con useTransition.
// ─────────────────────────────────────────────────────────────────────────

// «leaving»: dopo il salvataggio la pagina sta cambiando (router.push). Il
// tasto resta spento, altrimenti si riaccende per un attimo sulla pagina
// vecchia e un secondo tocco crea un doppione.
type Outcome = void | "leaving"

export type StartAction = (run: () => Outcome | Promise<Outcome>) => void

export function useActionPending(): [boolean, StartAction] {
  const [running, setRunning] = useState(0)
  const [, setThrown] = useState(null)

  const start = useCallback<StartAction>((run) => {
    setRunning((n) => n + 1)
    // run parte subito, nello stesso gesto: aprire una finestra o condividere
    // un file dopo un'attesa Safari non lo permette
    void (async () => {
      let outcome: Outcome = undefined
      try {
        outcome = await run()
      } catch (error) {
        setThrown(() => {
          throw error
        })
      } finally {
        if (outcome !== "leaving") setRunning((n) => n - 1)
      }
    })()
  }, [])

  return [running > 0, start]
}
