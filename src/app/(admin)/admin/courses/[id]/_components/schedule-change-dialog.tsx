"use client"

import * as React from "react"
import { useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { callAction } from "@/lib/actions/call-action"
import { useActionPending } from "@/lib/actions/use-action-pending"
import { useFormErrorGuide } from "@/lib/forms/use-form-error-guide"
import {
  describeScheduleChange,
  sameSlot,
  type ScheduleSlot,
} from "@/lib/schedules/schedule-validity"
import {
  scheduleChangeSchema,
  type ScheduleChangeValues,
} from "@/lib/schemas/course-schedule"
import { toDateInputValue } from "@/lib/utils/format"

import { changeScheduleFrom } from "../schedule-actions"
import { ScheduleSlotFields } from "./schedule-slot-fields"

type Props = {
  schedule: ScheduleSlot & { id: string }
  onClose: () => void
}

// «Cambia da una data…». Il modulo parte dall'orario di adesso e scrive cosa
// succede prima di salvare: fino a quando resta e da quando cambia.
export function ScheduleChangeDialog({ schedule, onClose }: Props) {
  const [isPending, startAction] = useActionPending()
  const form = useForm<ScheduleChangeValues>({
    resolver: zodResolver(scheduleChangeSchema),
    shouldFocusError: false,
    defaultValues: {
      // La data la sceglie chi compila: una proposta passerebbe inosservata
      from: undefined,
      dayOfWeek: schedule.dayOfWeek,
      startTime: schedule.startTime,
      endTime: schedule.endTime,
      location: schedule.location ?? "",
    },
  })
  const { formRef, onInvalid } = useFormErrorGuide(form.control)

  const values = useWatch({ control: form.control })
  const next: ScheduleSlot = {
    dayOfWeek: values.dayOfWeek ?? schedule.dayOfWeek,
    startTime: values.startTime ?? schedule.startTime,
    endTime: values.endTime ?? schedule.endTime,
    location: values.location?.trim() || null,
  }
  const unchanged = sameSlot(schedule, next)

  function onSubmit(data: ScheduleChangeValues) {
    startAction(async () => {
      const result = await callAction(() => changeScheduleFrom(schedule.id, data))
      if (result.ok) {
        toast.success("Cambio di orario salvato")
        onClose()
      } else {
        toast.error(result.error)
      }
    })
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cambia da una data</DialogTitle>
          <DialogDescription>
            Fino al giorno prima resta l&apos;orario di adesso.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form
            ref={formRef}
            onSubmit={form.handleSubmit(onSubmit, onInvalid)}
            className="space-y-4"
            noValidate
          >
            <FormField
              control={form.control}
              name="from"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Cambia dal</FormLabel>
                  <FormControl>
                    <Input
                      type="date"
                      value={field.value ? toDateInputValue(field.value) : ""}
                      onChange={(e) =>
                        field.onChange(
                          e.target.value ? new Date(e.target.value) : undefined,
                        )
                      }
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <ScheduleSlotFields />

            <p
              aria-live="polite"
              className="rounded-md border bg-muted/30 p-3 text-sm"
            >
              {unchanged
                ? "Scegli il nuovo giorno o la nuova ora."
                : values.from
                  ? describeScheduleChange(schedule, next, values.from)
                  : "Scegli da quale giorno cambia."}
            </p>

            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                onClick={onClose}
                disabled={isPending}
              >
                Annulla
              </Button>
              <Button type="submit" disabled={isPending || unchanged}>
                {isPending ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Salvataggio...
                  </>
                ) : (
                  "Salva il cambio"
                )}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
