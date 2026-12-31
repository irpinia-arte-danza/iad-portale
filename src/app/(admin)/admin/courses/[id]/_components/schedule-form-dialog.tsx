"use client"

import * as React from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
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
import {
  courseScheduleSchema,
  type CourseScheduleValues,
} from "@/lib/schemas/course-schedule"
import { toDateInputValue } from "@/lib/utils/format"
import { callAction } from "@/lib/actions/call-action"
import { useFormErrorGuide } from "@/lib/forms/use-form-error-guide"

import {
  createSchedule,
  updateSchedule,
} from "../schedule-actions"
import { ScheduleSlotFields } from "./schedule-slot-fields"

type Mode = "create" | "edit"

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: Mode
  courseId: string
  scheduleId?: string
  defaults?: Partial<CourseScheduleValues>
}

export function ScheduleFormDialog({
  open,
  onOpenChange,
  mode,
  courseId,
  scheduleId,
  defaults,
}: Props) {
  const today = new Date()
  const [busy, setBusy] = React.useState(false)
  const [endOfYear, setEndOfYear] = React.useState(
    defaults?.validTo == null,
  )

  const form = useForm<CourseScheduleValues>({
    resolver: zodResolver(courseScheduleSchema),
    shouldFocusError: false,
    defaultValues: {
      courseId,
      dayOfWeek: defaults?.dayOfWeek ?? 1,
      startTime: defaults?.startTime ?? "17:00",
      endTime: defaults?.endTime ?? "18:00",
      location: defaults?.location ?? "",
      validFrom: defaults?.validFrom ?? today,
      validTo: defaults?.validTo ?? null,
    },
  })

  const { formRef, onInvalid } = useFormErrorGuide(form.control)

  // La spunta «fino a fine anno» riparte dall'orario che si apre
  const openKey = open ? (scheduleId ?? "new") : null
  const [lastOpenKey, setLastOpenKey] = React.useState(openKey)
  if (openKey !== lastOpenKey) {
    setLastOpenKey(openKey)
    if (openKey !== null) setEndOfYear(defaults?.validTo == null)
  }

  // Reset form quando il dialog si riapre con defaults diversi (edit row diversa)
  React.useEffect(() => {
    if (open) {
      form.reset({
        courseId,
        dayOfWeek: defaults?.dayOfWeek ?? 1,
        startTime: defaults?.startTime ?? "17:00",
        endTime: defaults?.endTime ?? "18:00",
        location: defaults?.location ?? "",
        validFrom: defaults?.validFrom ?? today,
        validTo: defaults?.validTo ?? null,
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, scheduleId])

  async function onSubmit(values: CourseScheduleValues) {
    // Tolta la spunta e lasciata vuota la data, si salvava di nuovo «senza
    // fine»: la fine va scelta
    if (!endOfYear && !values.validTo) {
      form.setError("validTo", { message: "Scegli l'ultimo giorno" })
      return
    }
    setBusy(true)
    const payload: CourseScheduleValues = {
      ...values,
      validTo: endOfYear ? null : values.validTo,
    }
    const result =
      mode === "create"
        ? await callAction(() => createSchedule(payload))
        : await callAction(() => updateSchedule(scheduleId!, payload))

    if (result.ok) {
      toast.success(
        mode === "create" ? "Orario aggiunto" : "Orario aggiornato",
      )
      onOpenChange(false)
    } else {
      toast.error(result.error)
    }
    setBusy(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {mode === "create" ? "Nuovo orario" : "Correggi un errore"}
          </DialogTitle>
          <DialogDescription>
            {mode === "create"
              ? "Seleziona giorno, fascia oraria e periodo di validità."
              : "Riscrive l'orario anche per i giorni passati. Se cambia da un giorno in poi, usa «Cambia da una data…»."}
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form
            ref={formRef}
            onSubmit={form.handleSubmit(onSubmit, onInvalid)}
            className="space-y-4"
            noValidate
          >
            <ScheduleSlotFields />

            <FormField
              control={form.control}
              name="validFrom"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Valido dal</FormLabel>
                  <FormControl>
                    <Input
                      type="date"
                      value={
                        field.value ? toDateInputValue(field.value) : ""
                      }
                      onChange={(e) =>
                        field.onChange(
                          e.target.value
                            ? new Date(e.target.value)
                            : undefined,
                        )
                      }
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={endOfYear}
                  onCheckedChange={(c) => {
                    setEndOfYear(c === true)
                    // «Valido fino al» sparisce: una data sbagliata rimasta
                    // lì sotto bloccherebbe il salvataggio
                    if (c === true) {
                      form.setValue("validTo", null)
                      form.clearErrors("validTo")
                    }
                  }}
                />
                <span>Fino a fine anno accademico</span>
              </label>

              {!endOfYear ? (
                <FormField
                  control={form.control}
                  name="validTo"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Valido fino al</FormLabel>
                      <FormControl>
                        <Input
                          type="date"
                          value={
                            field.value
                              ? toDateInputValue(field.value)
                              : ""
                          }
                          onChange={(e) =>
                            field.onChange(
                              e.target.value
                                ? new Date(e.target.value)
                                : null,
                            )
                          }
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              ) : null}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                onClick={() => onOpenChange(false)}
                disabled={busy}
              >
                Annulla
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Salvataggio...
                  </>
                ) : mode === "create" ? (
                  "Aggiungi"
                ) : (
                  "Salva"
                )}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
