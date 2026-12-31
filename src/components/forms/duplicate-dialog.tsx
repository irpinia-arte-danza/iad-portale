"use client"

import { useState } from "react"
import Link from "next/link"

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  duplicateHref,
  duplicateReason,
  duplicateTitle,
  isBlocking,
  type PersonDuplicate,
} from "@/lib/people/duplicates"

// ─────────────────────────────────────────────────────────────────────────
// «C'è già Rosa Abate, 3 allieve.» — prima di creare una seconda scheda.
//
// Sta sopra il modulo, che resta aperto con quello che si è scritto: tornando
// indietro non si perde niente. «Crea lo stesso» non c'è quando coincide il
// codice fiscale, che non si può ripetere.
// ─────────────────────────────────────────────────────────────────────────

interface DuplicateDialogProps {
  duplicates: PersonDuplicate[]
  onClose: () => void
  // Assente in modifica: lì si può solo correggere
  createAnyway?: { label: string; onClick: () => void }
  // Dove c'è un'allieva a cui collegarlo; altrove si apre la scheda
  onLink?: (parentId: string) => void
  pending: boolean
}

export function DuplicateDialog({
  duplicates: found,
  onClose,
  createAnyway,
  onLink,
  pending,
}: DuplicateDialogProps) {
  // Mentre il riquadro si chiude l'elenco è già vuoto: si tiene l'ultimo
  const [duplicates, setDuplicates] = useState(found)
  if (found.length > 0 && found !== duplicates) setDuplicates(found)
  const [first, ...others] = duplicates
  const canCreate = createAnyway && !duplicates.some(isBlocking)

  return (
    <AlertDialog
      open={found.length > 0}
      onOpenChange={(open) => {
        if (!open && !pending) onClose()
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {others.length === 0 && first
              ? duplicateTitle(first)
              : "Ci sono già schede simili"}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {others.length === 0 && first
              ? duplicateReason(first)
              : "Controlla se è una di queste persone."}
          </AlertDialogDescription>
        </AlertDialogHeader>

        <ul className="space-y-2">
          {duplicates.map((d) => (
            <li key={d.id} className="space-y-2">
              {others.length > 0 ? (
                <p className="text-sm">
                  {duplicateTitle(d)}{" "}
                  <span className="text-muted-foreground">
                    {duplicateReason(d)}
                  </span>
                </p>
              ) : null}
              {d.kind === "parent" && !d.inTrash && d.alreadyLinked ? (
                <p className="text-sm text-muted-foreground">
                  È già fra i genitori di questa allieva.
                </p>
              ) : d.kind === "parent" && !d.inTrash && onLink ? (
                <Button
                  type="button"
                  className="min-h-11 w-full"
                  disabled={pending}
                  onClick={() => onLink(d.id)}
                >
                  {d.isFather ? "Collega lui" : "Collega lei"}
                </Button>
              ) : (
                <Button asChild className="min-h-11 w-full">
                  <Link href={duplicateHref(d)}>
                    {d.inTrash ? "Apri il Cestino" : "Apri la sua scheda"}
                  </Link>
                </Button>
              )}
            </li>
          ))}
        </ul>

        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-11" disabled={pending}>
            Torna al modulo
          </AlertDialogCancel>
          {canCreate ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={pending}
              onClick={createAnyway.onClick}
            >
              {createAnyway.label}
            </Button>
          ) : null}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
