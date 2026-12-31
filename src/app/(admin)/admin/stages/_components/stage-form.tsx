"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"

import {
  stageCreateSchema,
  type StageCreateValues,
} from "@/lib/schemas/stage"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Switch } from "@/components/ui/switch"
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { callAction } from "@/lib/actions/call-action"
import { useActionPending } from "@/lib/actions/use-action-pending"
import { EuroInput } from "@/components/forms/euro-input"
import { UnpaidRatesDialog } from "@/components/forms/unpaid-rates-dialog"
import { updatedRatesText } from "@/lib/events/event-texts"
import type {
  UnpaidRatesChoice,
  UnpaidRatesQuestion,
} from "@/lib/fees/unpaid-rates"

import { createStage, updateStage } from "../actions"

type StageFormProps = {
  mode?: "create" | "edit"
  stageId?: string
  defaultValues?: Partial<StageCreateValues>
  onSuccess?: () => void
}

function toDateInputValue(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

export function StageForm({
  mode = "create",
  stageId,
  defaultValues,
  onSuccess,
}: StageFormProps) {
  const router = useRouter()
  const [isPending, startTransition] = useActionPending()
  const [question, setQuestion] = useState<UnpaidRatesQuestion | null>(null)

  const form = useForm<StageCreateValues>({
    resolver: zodResolver(stageCreateSchema),
    defaultValues: {
      title: "",
      description: "",
      date: undefined as unknown as Date,
      startTime: "10:00",
      endTime: "12:00",
      location: "",
      capacity: 20,
      feeEur: 30,
      registrationOpen: true,
      registrationDeadline: null,
      ...defaultValues,
    },
  })

  function save(values: StageCreateValues, ratesChoice?: UnpaidRatesChoice) {
    startTransition(async () => {
      if (mode === "edit" && stageId) {
        const result = await callAction(() =>
          updateStage(stageId, values, ratesChoice),
        )
        if ("unpaidRates" in result) {
          setQuestion(result.unpaidRates)
          return
        }
        setQuestion(null)
        if (!result.ok) {
          toast.error(result.error)
          return
        }
        toast.success("Stage aggiornato", {
          description: updatedRatesText(result.data?.updatedRates),
        })
        router.refresh()
        onSuccess?.()
        return
      }

      const result = await callAction(() => createStage(values))
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success("Stage creato")
      if (result.data) router.push(`/admin/stages/${result.data.id}`)
      onSuccess?.()
      return "leaving"
    })
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit((values) => save(values))} className="space-y-5">
        <FormField
          control={form.control}
          name="title"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Titolo</FormLabel>
              <FormControl>
                <Input
                  placeholder="es. Workshop hip-hop con Maria Bianchi"
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="description"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Descrizione (opzionale)</FormLabel>
              <FormControl>
                <Textarea
                  rows={3}
                  placeholder="Dettagli evento, programma, docente ospite…"
                  {...field}
                  value={field.value ?? ""}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="date"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Data stage</FormLabel>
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

          <FormField
            control={form.control}
            name="registrationDeadline"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Scadenza iscrizioni (opzionale)</FormLabel>
                <FormControl>
                  <Input
                    type="date"
                    value={field.value ? toDateInputValue(field.value) : ""}
                    onChange={(e) =>
                      field.onChange(
                        e.target.value ? new Date(e.target.value) : null,
                      )
                    }
                  />
                </FormControl>
                <FormDescription>
                  Se assente, vale la data dello stage.
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="startTime"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Orario inizio</FormLabel>
                <FormControl>
                  <Input type="time" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="endTime"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Orario fine</FormLabel>
                <FormControl>
                  <Input type="time" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <FormField
          control={form.control}
          name="location"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Luogo</FormLabel>
              <FormControl>
                <Input
                  placeholder="es. Palestra IAD, Montella"
                  {...field}
                  value={field.value ?? ""}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="capacity"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Capienza</FormLabel>
                <FormControl>
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    value={field.value === 0 ? "" : field.value}
                    onChange={(e) =>
                      field.onChange(
                        e.target.value === ""
                          ? 0
                          : parseInt(e.target.value, 10),
                      )
                    }
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="feeEur"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Contributo (€)</FormLabel>
                <FormControl>
                  <EuroInput
                    blankZero
                    value={field.value}
                    onValueChange={(eur) => field.onChange(eur ?? 0)}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        {/* In modifica no: c'è l'interruttore della scheda, che vale subito */}
        {mode === "create" ? (
          <FormField
            control={form.control}
            name="registrationOpen"
            render={({ field }) => (
              <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3">
                <div className="space-y-0.5">
                  <FormLabel className="text-base">Iscrizioni aperte</FormLabel>
                  <FormDescription>
                    Se disattivato, lo stage è visibile ma chiuso ad iscrizioni.
                  </FormDescription>
                </div>
                <FormControl>
                  <Switch
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                </FormControl>
              </FormItem>
            )}
          />
        ) : null}

        <div className="flex sm:justify-end">
          <Button
            type="submit"
            disabled={isPending}
            className="w-full sm:w-auto"
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Salvataggio…
              </>
            ) : mode === "edit" ? (
              "Salva modifiche"
            ) : (
              "Crea stage"
            )}
          </Button>
        </div>
      </form>
      <UnpaidRatesDialog
        question={question}
        onClose={() => setQuestion(null)}
        onConfirm={(choice) => save(form.getValues(), choice)}
        pending={isPending}
      />
    </Form>
  )
}
