"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Calendar, Clock, Loader2, MapPin, UserPlus } from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"

import type { PortalWording } from "@/lib/portal/wording"

import type { ParentStageItem } from "../../_actions/stages"
import { parentEnrollAthletesInStage } from "../../_actions/stage-actions"

import { joinNames } from "@/lib/medical-certificates/request-plan"
import { formatDateShortWithArticle, formatEuro } from "@/lib/utils/format"
import { callAction } from "@/lib/actions/call-action"
import { useActionPending } from "@/lib/actions/use-action-pending"
import { UnsavedChanges } from "@/components/forms/unsaved-dialog-guard"
const DATE_IT = new Intl.DateTimeFormat("it-IT", {
  day: "2-digit",
  month: "long",
  year: "numeric",
})


type Props = {
  stage: ParentStageItem
  wording: PortalWording
  // Un'allieva che accede per sé iscrive una persona sola: sé stessa. Niente
  // elenco da spuntare, che sarebbe una lista con il proprio nome dentro.
  selfService: boolean
}

export function ParentStageCard({ stage, wording, selfService }: Props) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useActionPending()
  const [selected, setSelected] = useState<Set<string>>(new Set())

  // Uscendo senza iscrivere la scelta si perde: riaprendo si riparte da capo
  function changeOpen(next: boolean) {
    if (!next) setSelected(new Set())
    setOpen(next)
  }

  const enrollable = stage.myAthletes.filter((a) => !a.alreadyEnrolled)
  const alreadyEnrolled = stage.myAthletes.filter((a) => a.alreadyEnrolled)
  const spotsLeft = Math.max(0, stage.capacity - stage.enrolledCount)
  const full = spotsLeft <= 0

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function namesOf(ids: string[]): string {
    return joinNames(
      stage.myAthletes.filter((a) => ids.includes(a.id)).map((a) => a.firstName),
    )
  }

  function onSubmit() {
    const athleteIds = selfService
      ? enrollable.map((a) => a.id)
      : Array.from(selected)
    if (athleteIds.length === 0) {
      toast.error(wording.stageSelectNone)
      return
    }
    startTransition(async () => {
      const res = await callAction(() => parentEnrollAthletesInStage({
        stageId: stage.id,
        athleteIds,
      }))
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      const { enrolled, failed } = res.data!
      if (enrolled > 0) {
        const names = namesOf(
          athleteIds.filter((id) => !failed.some((f) => f.athleteId === id)),
        )
        toast.success(
          selfService
            ? "Iscrizione registrata"
            : `${enrolled === 1 ? "Iscritta" : "Iscritte"}: ${names}`,
        )
      }
      if (failed.length > 0) {
        toast.warning(
          selfService
            ? `Iscrizione non riuscita: ${failed[0].reason}`
            : `Non ${failed.length === 1 ? "iscritta" : "iscritte"}: ${namesOf(
                failed.map((f) => f.athleteId),
              )}. ${failed[0].reason}`,
        )
      }
      setSelected(new Set())
      setOpen(false)
      router.refresh()
    })
  }

  return (
    <Card>
      <CardHeader className="space-y-2">
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-base font-semibold leading-tight">
            {stage.title}
          </h3>
          {!stage.openForEnrollment ? null : full ? (
            <Badge variant="secondary" className="shrink-0">
              Esaurito
            </Badge>
          ) : (
            <Badge variant="outline" className="shrink-0 font-mono text-xs">
              {spotsLeft} posti
            </Badge>
          )}
        </div>
        {stage.description && (
          <p className="text-sm text-muted-foreground">{stage.description}</p>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        <ul className="space-y-1.5 text-sm">
          <li className="flex items-center gap-2 text-muted-foreground">
            <Calendar className="h-4 w-4 shrink-0" />
            <span>{DATE_IT.format(stage.date)}</span>
          </li>
          <li className="flex items-center gap-2 text-muted-foreground">
            <Clock className="h-4 w-4 shrink-0" />
            <span>
              {stage.startTime}–{stage.endTime}
            </span>
          </li>
          {stage.location && (
            <li className="flex items-center gap-2 text-muted-foreground">
              <MapPin className="h-4 w-4 shrink-0" />
              <span>{stage.location}</span>
            </li>
          )}
        </ul>

        <div className="rounded-md border bg-muted/30 p-3 text-sm">
          <span className="text-muted-foreground">Contributo:</span>{" "}
          <strong className="font-mono tabular-nums">
            {formatEuro(stage.feeCents)}
          </strong>
          {stage.registrationClosed ? (
            <p className="mt-1 text-xs text-muted-foreground">
              {stage.deadlinePassed && stage.registrationDeadline
                ? `Iscrizioni chiuse ${formatDateShortWithArticle(stage.registrationDeadline)}`
                : "Iscrizioni chiuse"}
            </p>
          ) : stage.registrationDeadline ? (
            <p className="mt-1 text-xs text-muted-foreground">
              Iscrizioni entro il{" "}
              {DATE_IT.format(stage.registrationDeadline)}
            </p>
          ) : null}
        </div>

        {alreadyEnrolled.length > 0 && (
          <ul className="space-y-1 rounded-md border bg-muted/30 px-3 py-2 text-sm">
            {alreadyEnrolled.map((a) => (
              <li key={a.id}>
                <strong className="font-medium">
                  {selfService ? "Sei iscritta" : `Iscritta: ${a.firstName}`}
                </strong>
                {a.paid
                  ? " · pagato"
                  : a.due
                    ? ` · da pagare ${formatEuro(a.due.amountCents)} entro ${formatDateShortWithArticle(a.due.dueDate)}`
                    : ""}
              </li>
            ))}
          </ul>
        )}

        {stage.openForEnrollment ? (
          <Dialog open={open} onOpenChange={changeOpen}>
            <DialogTrigger asChild>
              <Button
                className="min-h-11 w-full"
                disabled={full}
              >
                <UserPlus className="h-4 w-4" />
                {wording.stageEnrollButton}
              </Button>
            </DialogTrigger>
            <DialogContent>
              <UnsavedChanges when={!selfService && selected.size > 0} />
              <DialogHeader>
                <DialogTitle>Iscrizione a «{stage.title}»</DialogTitle>
                <DialogDescription>
                  {wording.stageSelectHint} Importo:{" "}
                  {formatEuro(stage.feeCents)}
                  {selfService ? "." : " per ciascuna."}
                </DialogDescription>
              </DialogHeader>
              {selfService ? null : (
                <ul className="divide-y rounded-md border">
                  {enrollable.map((a) => (
                    <li key={a.id} className="flex min-h-11 items-center gap-3 px-3">
                      <Checkbox
                        id={`p-a-${stage.id}-${a.id}`}
                        checked={selected.has(a.id)}
                        onCheckedChange={() => toggle(a.id)}
                      />
                      <label
                        htmlFor={`p-a-${stage.id}-${a.id}`}
                        className="flex min-h-11 flex-1 cursor-pointer items-center text-sm"
                      >
                        {a.firstName} {a.lastName}
                      </label>
                    </li>
                  ))}
                </ul>
              )}
              <DialogFooter>
                <Button
                  variant="outline"
                  className="min-h-11 w-full sm:w-auto"
                  onClick={() => changeOpen(false)}
                  disabled={isPending}
                >
                  Annulla
                </Button>
                <Button
                  className="min-h-11 w-full sm:w-auto"
                  onClick={onSubmit}
                  disabled={isPending}
                >
                  {isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Iscrizione…
                    </>
                  ) : selfService ? (
                    "Conferma"
                  ) : (
                    `Iscrivi (${selected.size})`
                  )}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        ) : null}
      </CardContent>
    </Card>
  )
}
