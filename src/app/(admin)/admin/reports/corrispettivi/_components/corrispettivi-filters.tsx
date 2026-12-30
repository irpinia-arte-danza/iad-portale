"use client"

import { useTransition } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import type { FeeType, PaymentMethod } from "@prisma/client"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { FEE_TYPE_LABELS, PAYMENT_METHOD_LABELS } from "@/lib/schemas/payment"
import {
  CORRISPETTIVI_PRESETS,
  corrispettiviPresetRange,
  matchCorrispettiviPreset,
} from "@/lib/reports/corrispettivi-periods"

interface CorrispettiviFiltersProps {
  defaultFrom: string
  defaultTo: string
  defaultFeeType?: FeeType
  defaultMethod?: PaymentMethod
  // Il giorno di Roma, dalla pagina
  todayIso: string
}

const FEE_TYPE_ORDER: FeeType[] = [
  "MONTHLY",
  "TRIMESTER",
  "ASSOCIATION",
  "STAGE",
  "SHOWCASE_1",
  "SHOWCASE_2",
  "COSTUME",
  "TRIAL_LESSON",
  "OTHER",
]

const METHOD_ORDER: PaymentMethod[] = [
  "TRANSFER",
  "CASH",
  "POS",
  "SUMUP_LINK",
  "OTHER",
]

const ALL = "__all__"

export function CorrispettiviFilters({
  defaultFrom,
  defaultTo,
  defaultFeeType,
  defaultMethod,
  todayIso,
}: CorrispettiviFiltersProps) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [, startTransition] = useTransition()

  function pushWithParams(next: Record<string, string | null>) {
    const params = new URLSearchParams(searchParams.toString())
    for (const [key, value] of Object.entries(next)) {
      if (value === null || value === "" || value === ALL) {
        params.delete(key)
      } else {
        params.set(key, value)
      }
    }
    startTransition(() => {
      router.push(`${pathname}?${params.toString()}`)
    })
  }

  const activePreset = matchCorrispettiviPreset(
    { from: defaultFrom, to: defaultTo },
    todayIso,
  )

  function resetFilters() {
    pushWithParams({
      ...corrispettiviPresetRange("this-month", todayIso),
      feeType: null,
      method: null,
    })
  }

  function updateDate(key: "from" | "to", value: string) {
    if (!value) return
    pushWithParams({ [key]: value })
  }

  return (
    <div className="flex flex-col gap-4 rounded-lg border bg-card p-4">
      <div
        role="group"
        aria-label="Periodo dei corrispettivi"
        className="flex flex-wrap gap-2"
      >
        {CORRISPETTIVI_PRESETS.map(({ key, label }) => {
          const active = activePreset === key
          return (
            <Button
              key={key}
              type="button"
              variant={active ? "default" : "outline"}
              aria-pressed={active}
              className="h-11 rounded-full px-4"
              onClick={() =>
                pushWithParams(corrispettiviPresetRange(key, todayIso))
              }
            >
              {label}
            </Button>
          )
        })}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1">
          <Label htmlFor="from">Dal</Label>
          <Input
            id="from"
            type="date"
            value={defaultFrom}
            onChange={(e) => updateDate("from", e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="to">Al</Label>
          <Input
            id="to"
            type="date"
            value={defaultTo}
            onChange={(e) => updateDate("to", e.target.value)}
          />
        </div>

        <div className="space-y-1">
          <Label>Causale</Label>
          <Select
            value={defaultFeeType ?? ALL}
            onValueChange={(value) =>
              pushWithParams({ feeType: value === ALL ? null : value })
            }
          >
            <SelectTrigger>
              <SelectValue placeholder="Tutti i tipi" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Tutti i tipi</SelectItem>
              {FEE_TYPE_ORDER.map((type) => (
                <SelectItem key={type} value={type}>
                  {FEE_TYPE_LABELS[type]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label>Metodo</Label>
          <Select
            value={defaultMethod ?? ALL}
            onValueChange={(value) =>
              pushWithParams({ method: value === ALL ? null : value })
            }
          >
            <SelectTrigger>
              <SelectValue placeholder="Tutti i metodi" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Tutti i metodi</SelectItem>
              {METHOD_ORDER.map((method) => (
                <SelectItem key={method} value={method}>
                  {PAYMENT_METHOD_LABELS[method]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex justify-end">
        <Button type="button" variant="ghost" size="sm" onClick={resetFilters}>
          Togli i filtri
        </Button>
      </div>
    </div>
  )
}
