"use client"

import { useId, useState } from "react"
import { Loader2 } from "lucide-react"

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type {
  UnpaidRatesChoice,
  UnpaidRatesQuestion,
} from "@/lib/fees/unpaid-rates"

// Sta sopra il modulo, che resta aperto con quello che si è scritto. La
// scelta già accesa è «non toccarle» (perché: src/lib/fees/unpaid-rates.ts).

interface UnpaidRatesDialogProps {
  question: UnpaidRatesQuestion | null
  onClose: () => void
  onConfirm: (choice: UnpaidRatesChoice) => void
  pending: boolean
}

export function UnpaidRatesDialog({
  question,
  onClose,
  onConfirm,
  pending,
}: UnpaidRatesDialogProps) {
  return (
    <AlertDialog
      open={question !== null}
      onOpenChange={(open) => {
        if (!open && !pending) onClose()
      }}
    >
      <AlertDialogContent>
        {question ? (
          <Question question={question} onConfirm={onConfirm} pending={pending} />
        ) : null}
      </AlertDialogContent>
    </AlertDialog>
  )
}

const OPTION_CLASS =
  "flex min-h-11 cursor-pointer items-start gap-3 rounded-md border px-3 py-2.5 text-sm has-[:checked]:border-primary has-[:checked]:bg-muted/50"

function Question({
  question,
  onConfirm,
  pending,
}: {
  question: UnpaidRatesQuestion
  onConfirm: (choice: UnpaidRatesChoice) => void
  pending: boolean
}) {
  const name = useId()
  const { months } = question
  const [mode, setMode] = useState<UnpaidRatesChoice["mode"]>("KEEP")
  const [from, setFrom] = useState(question.defaultMonth ?? months[0]?.key)

  const total = months.reduce((sum, m) => sum + m.count, 0)
  const updated = months
    .filter((m) => from !== undefined && m.key >= from)
    .reduce((sum, m) => sum + m.count, 0)

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>{question.title}</AlertDialogTitle>
        <AlertDialogDescription>
          {question.updateText === null
            ? "Non cambiano con questo salvataggio."
            : "Scegli cosa farne prima di salvare."}
        </AlertDialogDescription>
      </AlertDialogHeader>

      {question.details.length > 0 ? (
        <ul className="space-y-1 text-sm">
          {question.details.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}

      <div role="radiogroup" aria-label="Rate non pagate" className="space-y-2">
        <label className={OPTION_CLASS}>
          <input
            type="radio"
            name={name}
            checked={mode === "KEEP"}
            onChange={() => setMode("KEEP")}
            className="mt-0.5 size-4 shrink-0 accent-primary"
          />
          <span>
            <span className="block font-medium">Non toccarle</span>
            <span className="block text-muted-foreground">{question.keepText}</span>
          </span>
        </label>
        {question.updateText !== null ? (
          <label className={OPTION_CLASS}>
            <input
              type="radio"
              name={name}
              checked={mode === "UPDATE"}
              onChange={() => setMode("UPDATE")}
              className="mt-0.5 size-4 shrink-0 accent-primary"
            />
            <span>
              <span className="block font-medium">Aggiornale</span>
              <span className="block text-muted-foreground">{question.updateText}</span>
            </span>
          </label>
        ) : null}
      </div>

      {mode === "UPDATE" && months.length > 0 ? (
        <div className="space-y-2">
          <p className="text-sm font-medium" id={`${name}-from`}>
            Da quale mese
          </p>
          <Select value={from} onValueChange={setFrom}>
            <SelectTrigger aria-labelledby={`${name}-from`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {months.map((m) => (
                <SelectItem key={m.key} value={m.key}>
                  {m.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {updated === 1 ? "1 rata aggiornata" : `${updated} rate aggiornate`}
            {total > updated
              ? `, ${total - updated} ${total - updated === 1 ? "resta com'è" : "restano come sono"}`
              : ""}
            .
          </p>
        </div>
      ) : null}

      <AlertDialogFooter>
        <AlertDialogCancel className="min-h-11" disabled={pending}>
          Torna al modulo
        </AlertDialogCancel>
        <Button
          type="button"
          className="min-h-11"
          disabled={pending}
          onClick={() => onConfirm(mode === "KEEP" ? { mode } : { mode, from })}
        >
          {pending ? <Loader2 className="size-4 animate-spin" /> : null}
          {mode === "KEEP" ? "Salva senza toccarle" : "Salva e aggiorna"}
        </Button>
      </AlertDialogFooter>
    </>
  )
}
