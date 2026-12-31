"use client"

import { useFormContext } from "react-hook-form"

import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { DAY_OF_WEEK_LABELS } from "@/lib/schemas/course-schedule"

type SlotValues = {
  dayOfWeek: number
  startTime: string
  endTime: string
  location?: string
}

// Giorno, ora e luogo: gli stessi campi in «Nuovo orario», «Correggi un
// errore» e «Cambia da una data…»
export function ScheduleSlotFields() {
  const { control } = useFormContext<SlotValues>()

  return (
    <>
      <FormField
        control={control}
        name="dayOfWeek"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Giorno</FormLabel>
            <Select
              value={String(field.value)}
              onValueChange={(v) => field.onChange(Number(v))}
            >
              <FormControl>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                {DAY_OF_WEEK_LABELS.map((label, idx) => (
                  <SelectItem key={idx} value={String(idx)}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FormMessage />
          </FormItem>
        )}
      />

      <div className="grid grid-cols-2 gap-3">
        <FormField
          control={control}
          name="startTime"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Inizio</FormLabel>
              <FormControl>
                <Input type="time" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={control}
          name="endTime"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Fine</FormLabel>
              <FormControl>
                <Input type="time" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>

      <FormField
        control={control}
        name="location"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Luogo (opzionale)</FormLabel>
            <FormControl>
              <Input placeholder="es. Sala A" {...field} value={field.value ?? ""} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    </>
  )
}
