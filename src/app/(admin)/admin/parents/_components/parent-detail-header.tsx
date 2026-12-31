"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"
import { Mail, MessageCircle, Pencil, Trash2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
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
import { whatsappHref } from "@/lib/utils/whatsapp"
import { callAction } from "@/lib/actions/call-action"
import { useActionPending } from "@/lib/actions/use-action-pending"

import { softDeleteParent } from "../actions"
import { ParentForm } from "./parent-form"

interface ParentDetailHeaderProps {
  parent: {
    id: string
    userId: string | null
    firstName: string
    lastName: string
    email: string | null
    phone: string | null
    receivesEmailCommunications: boolean
    remindersEnabled: boolean
    dateOfBirth: Date | null
    fiscalCode: string | null
    placeOfBirth: string | null
    provinceOfBirth: string | null
    residenceStreet: string | null
    residenceNumber: string | null
    residenceCity: string | null
    residenceProvince: string | null
    residenceCap: string | null
  }
  // Aperta direttamente sulla modifica
  startEditing?: boolean
}

export function ParentDetailHeader({
  parent,
  startEditing = false,
}: ParentDetailHeaderProps) {
  const router = useRouter()
  const [editOpen, setEditOpen] = useState(startEditing)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [isPending, startTransition] = useActionPending()

  const whatsapp = whatsappHref(parent.phone)

  function handleDelete() {
    startTransition(async () => {
      const result = await callAction(() => softDeleteParent(parent.id))
      if (result.ok) {
        toast.success("Genitore eliminato")
        router.push("/admin/parents")
        return "leaving"
      } else {
        toast.error(result.error)
      }
    })
  }

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {parent.email && (
          <Button variant="outline" size="sm" asChild>
            <a href={`mailto:${parent.email}`}>
              <Mail className="h-4 w-4" />
              Email
            </a>
          </Button>
        )}
        {whatsapp && (
          <Button variant="outline" size="sm" asChild>
            <a
              href={whatsapp}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageCircle className="h-4 w-4" />
              WhatsApp
            </a>
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
          <Pencil className="h-4 w-4" />
          Modifica
        </Button>
        <Button variant="outline" size="sm" onClick={() => setDeleteOpen(true)}>
          <Trash2 className="h-4 w-4" />
          Elimina
        </Button>
      </div>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Modifica genitore</DialogTitle>
            <DialogDescription>
              Aggiorna i dati di {parent.firstName} {parent.lastName}.
            </DialogDescription>
          </DialogHeader>
          <ParentForm
            mode="edit"
            parentId={parent.id}
            hasAccess={parent.userId !== null}
            anagraficaOpen={startEditing}
            defaultValues={{
              firstName: parent.firstName,
              lastName: parent.lastName,
              email: parent.email ?? "",
              phone: parent.phone ?? "",
              receivesEmailCommunications: parent.receivesEmailCommunications,
              remindersEnabled: parent.remindersEnabled,
              dateOfBirth: parent.dateOfBirth ?? undefined,
              fiscalCode: parent.fiscalCode ?? "",
              placeOfBirth: parent.placeOfBirth ?? "",
              provinceOfBirth: parent.provinceOfBirth ?? "",
              residenceStreet: parent.residenceStreet ?? "",
              residenceNumber: parent.residenceNumber ?? "",
              residenceCity: parent.residenceCity ?? "",
              residenceProvince: parent.residenceProvince ?? "",
              residenceCap: parent.residenceCap ?? "",
            }}
            onSuccess={() => {
              setEditOpen(false)
              router.refresh()
            }}
          />
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminare questo genitore?</AlertDialogTitle>
            <AlertDialogDescription>
              Stai per eliminare {parent.firstName} {parent.lastName}.
              Si può ripristinare dal Cestino, ma il genitore non
              sarà più visibile nell&apos;elenco.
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
