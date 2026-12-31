"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Trash2 } from "lucide-react"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { PaidEventWarning } from "@/components/paid-event-warning"
import { Switch } from "@/components/ui/switch"
import { callAction } from "@/lib/actions/call-action"
import { useActionPending } from "@/lib/actions/use-action-pending"

import { softDeleteStage, toggleRegistrationOpen } from "../../actions"
import { StageForm } from "../../_components/stage-form"
import type { StageWithDetails } from "../../queries"

type Props = {
  stage: StageWithDetails
  // Pagamenti già registrati per questo stage
  paidCount: number
}

export function StageInfoTab({ stage, paidCount }: Props) {
  const router = useRouter()
  const [pendingToggle, startToggleTransition] = useActionPending()
  const [pendingDelete, startDeleteTransition] = useActionPending()
  const [open, setOpen] = useState(stage.registrationOpen)

  function onToggle(next: boolean) {
    setOpen(next)
    startToggleTransition(async () => {
      const res = await callAction(() => toggleRegistrationOpen(stage.id, next))
      if (!res.ok) {
        toast.error(res.error)
        setOpen(!next) // rollback ottimistico
      } else {
        toast.success(next ? "Iscrizioni aperte" : "Iscrizioni chiuse")
        router.refresh()
      }
    })
  }

  function onDelete() {
    startDeleteTransition(async () => {
      const res = await callAction(() => softDeleteStage(stage.id, paidCount))
      if (!res.ok) {
        toast.error(res.error)
        router.refresh()
      } else {
        toast.success("Stage spostato nel Cestino")
        router.push("/admin/stages")
        return "leaving"
      }
    })
  }

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>Dettagli stage</CardTitle>
        </CardHeader>
        <CardContent>
          <StageForm
            mode="edit"
            stageId={stage.id}
            defaultValues={{
              title: stage.title,
              description: stage.description ?? "",
              date: stage.date,
              startTime: stage.startTime,
              endTime: stage.endTime,
              location: stage.location ?? "",
              capacity: stage.capacity,
              feeEur: stage.feeCents / 100,
              registrationDeadline: stage.registrationDeadline,
            }}
          />
        </CardContent>
      </Card>

      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Iscrizioni</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex flex-col gap-1">
                <Label htmlFor="reg-open">Iscrizioni aperte</Label>
                <p className="text-xs text-muted-foreground">
                  Vale subito, senza salvare. Spento: nessuna può più iscriversi.
                </p>
              </div>
              <Switch
                id="reg-open"
                checked={open}
                disabled={pendingToggle || stage.deletedAt !== null}
                onCheckedChange={onToggle}
              />
            </div>
          </CardContent>
        </Card>

        {stage.deletedAt === null && (
          <Card className="border-destructive/40">
            <CardHeader>
              <CardTitle className="text-base text-destructive">
                Zona pericolosa
              </CardTitle>
            </CardHeader>
            <CardContent>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    variant="destructive"
                    className="w-full"
                    disabled={pendingDelete}
                  >
                    {pendingDelete ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Cancellazione…
                      </>
                    ) : (
                      <>
                        <Trash2 className="h-4 w-4" />
                        Cancella stage
                      </>
                    )}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Cancellare lo stage?</AlertDialogTitle>
                    <AlertDialogDescription>
                      Lo stage va nel Cestino, da dove si può ripristinare con le sue iscrizioni. Finché è lì, le famiglie non vedono né lo stage né le rate da pagare.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <PaidEventWarning count={paidCount} />
                  <AlertDialogFooter>
                    <AlertDialogCancel>Annulla</AlertDialogCancel>
                    <AlertDialogAction onClick={onDelete}>
                      {paidCount > 0 ? "Cancella lo stesso" : "Cancella"}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}
