"use client"

import { createContext, useContext, useState } from "react"

import { ReceiptIssueDialog } from "../../receipts/_components/receipt-issue-dialog"
import { useReceiptIssue } from "../../receipts/_components/use-receipt-issue"

// ─────────────────────────────────────────────────────────────────────────
// «Emetti ricevuta» dall'elenco Pagamenti: una finestra sola, che vive nel
// layout e non nella riga.
//
// Con il filtro «Senza ricevuta» la riga sparisce appena la ricevuta è emessa,
// e all'ultima sparisce l'elenco intero: la finestra per consegnarla si
// chiudeva da sola insieme a loro (docs/gotchas.md §17.38 e §17.66).
// ─────────────────────────────────────────────────────────────────────────

type IssueReceipt = (paymentId: string, onIssued?: () => void) => void

const ReceiptIssueContext = createContext<IssueReceipt | null>(null)

export function useIssueReceipt(): IssueReceipt {
  const issue = useContext(ReceiptIssueContext)
  if (!issue) throw new Error("useIssueReceipt fuori da ReceiptIssueProvider")
  return issue
}

export function ReceiptIssueProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const { state, begin, confirm, reset } = useReceiptIssue()
  // Chi ha aperto la finestra può voler rileggere i suoi dati alla chiusura
  const [onIssued, setOnIssued] = useState<{ run?: () => void }>({})

  function issue(paymentId: string, callback?: () => void) {
    setOnIssued({ run: callback })
    void begin(paymentId)
  }

  function close() {
    const issuedNow = state.phase === "issued" && !state.alreadyIssued
    reset()
    if (issuedNow) onIssued.run?.()
  }

  return (
    <ReceiptIssueContext value={issue}>
      {children}
      <ReceiptIssueDialog state={state} onConfirm={confirm} onClose={close} />
    </ReceiptIssueContext>
  )
}
