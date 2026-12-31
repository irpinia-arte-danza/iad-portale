"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { Textarea } from "@/components/ui/textarea"

import {
  waiveScheduleSchema,
  type WaiveScheduleValues,
} from "@/lib/schemas/payment-schedule"

import { waiveSchedule } from "../schedules-actions"

import { formatEuro } from "@/lib/utils/format"
import { callAction } from "@/lib/actions/call-action"
import { useActionPending } from "@/lib/actions/use-action-pending"
import { useResetOnOpen } from "@/lib/forms/use-reset-on-open"
interface ScheduleWaiveDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  schedule: {
    id: string
    courseName: string
    dueDate: Date
    amountCents: number
  }
  onSuccess?: () => void
}

function formatDate(date: Date): string {
  return new Date(date).toLocaleDateString("it-IT", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}

export function ScheduleWaiveDialog({
  open,
  onOpenChange,
  schedule,
  onSuccess,
}: ScheduleWaiveDialogProps) {
  const [isPending, startTransition] = useActionPending()

  const defaultValues: WaiveScheduleValues = { waiverReason: "" }
  const form = useForm<WaiveScheduleValues>({
    resolver: zodResolver(waiveScheduleSchema),
    defaultValues,
  })
  useResetOnOpen(form.reset, open, defaultValues)

  function onSubmit(values: WaiveScheduleValues) {
    startTransition(async () => {
      const result = await callAction(() => waiveSchedule(schedule.id, values))
      if (result.ok) {
        toast.success("Scadenza segnata come non dovuta", {
          description:
            "Per annullare: Scheda allieva › Contributi › Rimetti come dovuta.",
        })
        onOpenChange(false)
        form.reset()
        onSuccess?.()
      } else {
        toast.error(result.error)
      }
    })
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Segnare la scadenza come non dovuta?</AlertDialogTitle>
          <AlertDialogDescription>
            {schedule.courseName} — scadenza {formatDate(schedule.dueDate)} —{" "}
            {formatEuro(schedule.amountCents)}. Questo contributo non è dovuto e non
            verrà richiesto. Indica il motivo (es. mese di chiusura, borsa di
            studio).
          </AlertDialogDescription>
        </AlertDialogHeader>
        <Form {...form}>
          <form
            id="waive-schedule-form"
            onSubmit={form.handleSubmit(onSubmit)}
            className="space-y-4"
          >
            <FormField
              control={form.control}
              name="waiverReason"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Motivo</FormLabel>
                  <FormControl>
                    <Textarea
                      rows={3}
                      placeholder="Es. mese di chiusura, borsa di studio…"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </form>
        </Form>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>Annulla</AlertDialogCancel>
          <Button
            type="submit"
            form="waive-schedule-form"
            disabled={isPending}
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Salvataggio…
              </>
            ) : (
              "Segna come non dovuta"
            )}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
