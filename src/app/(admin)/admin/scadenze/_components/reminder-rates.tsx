"use client"

import { Checkbox } from "@/components/ui/checkbox"
import { dueLabel } from "@/lib/scadenze/due-label"
import { rateLabel, ratesByAthlete } from "@/lib/scadenze/reminder-message"
import { reminderSummaryLabel } from "@/lib/scadenze/reminder-trace"
import { formatEuro } from "@/lib/utils/format"

import type { FamilyRate } from "../actions"

interface ReminderRatesProps {
  rates: FamilyRate[]
  checked: Set<string>
  disabled: boolean
  onToggle: (scheduleId: string, checked: boolean) => void
}

// Le rate in ritardo della famiglia, divise per figlia, con il totale di
// quelle spuntate
export function ReminderRates({
  rates,
  checked,
  disabled,
  onToggle,
}: ReminderRatesProps) {
  const chosen = rates.filter((r) => checked.has(r.scheduleId))
  const total = chosen.reduce((sum, r) => sum + r.amountCents, 0)
  const now = new Date()

  return (
    <div role="group" aria-label="Rate da sollecitare" className="rounded-md border">
      {ratesByAthlete(rates).map((group) => (
        <section key={group.athleteId} className="border-b px-3 py-2">
          <h3 className="text-sm font-medium">{group.athleteName}</h3>
          <ul>
            {group.rates.map((r) => {
              const label = rateLabel(r, group.rates)
              return (
                <li key={r.scheduleId}>
                  <label className="flex min-h-11 items-center gap-3 py-1 text-sm">
                    <Checkbox
                      className="size-5"
                      checked={checked.has(r.scheduleId)}
                      disabled={disabled}
                      onCheckedChange={(c) => onToggle(r.scheduleId, c === true)}
                      aria-label={`${label}, ${group.athleteName}`}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block first-letter:uppercase">{label}</span>
                      <span className="block text-xs text-muted-foreground">
                        {dueLabel(r.dueDate, now).text} ·{" "}
                        {reminderSummaryLabel(r.reminders, now)}
                      </span>
                    </span>
                    <span className="font-mono">{formatEuro(r.amountCents)}</span>
                  </label>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      <p
        data-slot="reminder-total"
        className="flex items-center justify-between gap-3 px-3 py-2 text-sm font-medium"
      >
        <span>
          Totale · {chosen.length === 1 ? "1 rata" : `${chosen.length} rate`}
        </span>
        <span className="font-mono">{formatEuro(total)}</span>
      </p>
    </div>
  )
}
