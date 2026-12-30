"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Form } from "@/components/ui/form"
import { Button } from "@/components/ui/button"

import {
  guardianRelationSchema,
  type GuardianRelationValues,
} from "@/lib/schemas/guardian"
import { callAction } from "@/lib/actions/call-action"
import { useActionPending } from "@/lib/actions/use-action-pending"
import { useResetOnOpen } from "@/lib/forms/use-reset-on-open"
import type { ParentRelationship } from "@prisma/client"
import { updateGuardianRelation } from "../guardians-actions"
import { GuardianRelationFields } from "./guardian-relation-fields"

// Solo quello che il dialog usa: lo aprono la scheda allieva (un genitore
// fra quelli della figlia) e la scheda genitore (una figlia fra le sue)
export type GuardianEditRelation = {
  id: string
  relationship: ParentRelationship
  isPrimaryContact: boolean
  isPrimaryPayer: boolean
  isPickupAuthorized: boolean
  hasParentalAuthority: boolean
  parent: { firstName: string; lastName: string }
}

// Gli altri genitori della stessa allieva: decidono quali flag esclusivi
// (contatto, pagante) sono già presi
export type GuardianOtherRelation = {
  isPrimaryContact: boolean
  isPrimaryPayer: boolean
  parent: { firstName: string; lastName: string }
}

interface GuardianEditDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  athleteParent: GuardianEditRelation
  otherRelations: GuardianOtherRelation[]
  onSuccess?: () => void
}

export function GuardianEditDialog({
  open,
  onOpenChange,
  athleteParent,
  otherRelations,
  onSuccess,
}: GuardianEditDialogProps) {
  const [isPending, startTransition] = useActionPending()

  const lockedPrimaryContact = otherRelations.find((r) => r.isPrimaryContact)
  const lockedPrimaryPayer = otherRelations.find((r) => r.isPrimaryPayer)

  const lockedPrimaryContactName = lockedPrimaryContact
    ? `${lockedPrimaryContact.parent.firstName} ${lockedPrimaryContact.parent.lastName}`
    : null
  const lockedPrimaryPayerName = lockedPrimaryPayer
    ? `${lockedPrimaryPayer.parent.firstName} ${lockedPrimaryPayer.parent.lastName}`
    : null

  const defaultValues: GuardianRelationValues = {
    relationship: athleteParent.relationship,
    isPrimaryContact: athleteParent.isPrimaryContact,
    isPrimaryPayer: athleteParent.isPrimaryPayer,
    isPickupAuthorized: athleteParent.isPickupAuthorized,
    hasParentalAuthority: athleteParent.hasParentalAuthority,
  }
  const form = useForm<GuardianRelationValues>({
    resolver: zodResolver(guardianRelationSchema),
    defaultValues,
  })
  useResetOnOpen(form.reset, open, defaultValues)

  function onSubmit(values: GuardianRelationValues) {
    startTransition(async () => {
      const result = await callAction(() => updateGuardianRelation(athleteParent.id, values))
      if (result.ok) {
        toast.success("Relazione aggiornata")
        onOpenChange(false)
        onSuccess?.()
      } else {
        toast.error(result.error)
      }
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Modifica relazione</DialogTitle>
          <DialogDescription>
            Grado di parentela e permessi di{" "}
            {athleteParent.parent.firstName} {athleteParent.parent.lastName}.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
            <GuardianRelationFields
              lockedPrimaryContactName={lockedPrimaryContactName}
              lockedPrimaryPayerName={lockedPrimaryPayerName}
            />
            <div className="flex sm:justify-end">
              <Button
                type="submit"
                disabled={isPending}
                className="w-full sm:w-auto"
              >
                {isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Salvataggio...
                  </>
                ) : (
                  "Salva modifiche"
                )}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
