"use client"

import { useState } from "react"
import { Pencil, Trash2, Wallet } from "lucide-react"
import { toast } from "sonner"

import {
  RowActionsRenderer,
  type RowAction,
  type RowActionsLayout,
} from "@/components/lists/row-actions"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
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
import { callAction } from "@/lib/actions/call-action"
import { useActionPending } from "@/lib/actions/use-action-pending"

import { softDeleteAthlete } from "../actions"
import { AthleteForm } from "./athlete-form"

interface AthleteRowActionsProps {
  // "responsive": tasti a tutta larghezza in card, menu ⋯ in tabella
  layout?: RowActionsLayout
  // Contributi in ritardo: in card compare il tasto «Incassa»
  hasOverdue?: boolean
  athlete: {
    id: string
    firstName: string
    lastName: string
    dateOfBirth: Date
    gender: "F" | "M" | "OTHER"
    email: string | null
    userId: string | null
    phone: string | null
    linkedParents: number
    fiscalCode: string | null
    placeOfBirth: string | null
    provinceOfBirth: string | null
    residenceStreet: string | null
    residenceNumber: string | null
    residenceCity: string | null
    residenceProvince: string | null
    residenceCap: string | null
    instructorNotes: string | null
  }
}

export function AthleteRowActions({
  athlete,
  layout,
  hasOverdue = false,
}: AthleteRowActionsProps) {
  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [isPending, startTransition] = useActionPending()

  function handleDelete() {
    startTransition(async () => {
      const result = await callAction(() => softDeleteAthlete(athlete.id))
      if (result.ok) {
        toast.success("Allieva eliminata")
        setDeleteOpen(false)
      } else {
        toast.error(result.error)
      }
    })
  }

  const actions: RowAction[] = [
    // In card è il tasto della riga, e solo se c'è qualcosa in ritardo: apre
    // la scheda, che comincia da «Da incassare». In tabella c'è già la
    // colonna Contributi accanto al nome, che è il link alla stessa scheda.
    ...(hasOverdue
      ? [
          {
            key: "collect",
            label: "Incassa",
            icon: Wallet,
            href: `/admin/athletes/${athlete.id}`,
            primary: true,
            cardOnly: true,
          } satisfies RowAction,
        ]
      : []),
    {
      key: "edit",
      label: "Modifica",
      icon: Pencil,
      onSelect: () => setEditOpen(true),
    },
    {
      key: "delete",
      label: "Elimina",
      icon: Trash2,
      destructive: true,
      separatorBefore: true,
      onSelect: () => setDeleteOpen(true),
    },
  ]

  return (
    <>
      <RowActionsRenderer actions={actions} layout={layout} />

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Modifica allieva</DialogTitle>
            <DialogDescription>
              Aggiorna i dati di {athlete.firstName} {athlete.lastName}.
            </DialogDescription>
          </DialogHeader>
          <AthleteForm
            mode="edit"
            athleteId={athlete.id}
            linkedParents={athlete.linkedParents}
            hasAccess={athlete.userId !== null}
            defaultValues={{
              firstName: athlete.firstName,
              lastName: athlete.lastName,
              dateOfBirth: athlete.dateOfBirth,
              gender: athlete.gender,
              email: athlete.email ?? "",
              phone: athlete.phone ?? "",
              fiscalCode: athlete.fiscalCode ?? "",
              placeOfBirth: athlete.placeOfBirth ?? "",
              provinceOfBirth: athlete.provinceOfBirth ?? "",
              residenceStreet: athlete.residenceStreet ?? "",
              residenceNumber: athlete.residenceNumber ?? "",
              residenceCity: athlete.residenceCity ?? "",
              residenceProvince: athlete.residenceProvince ?? "",
              residenceCap: athlete.residenceCap ?? "",
              instructorNotes: athlete.instructorNotes ?? "",
            }}
            onSuccess={() => setEditOpen(false)}
          />
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminare questa allieva?</AlertDialogTitle>
            <AlertDialogDescription>
              Stai per eliminare {athlete.firstName} {athlete.lastName}.
              Si può ripristinare dal Cestino, ma l&apos;allieva
              non sarà più visibile nell&apos;elenco. I genitori collegati
              restano intatti.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>Annulla</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isPending ? "Eliminazione..." : "Elimina"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
