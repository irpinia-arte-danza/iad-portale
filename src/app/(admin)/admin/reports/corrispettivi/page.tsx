import { FeeType, PaymentMethod } from "@prisma/client"

import { YearNotice } from "@/components/year-notice"
import { YearSelector } from "@/components/year-selector"
import { bilancioPresetRange } from "@/lib/bilancio/periods"
import { todayDateOnly } from "@/lib/utils/date-only"
import { formatEuro } from "@/lib/utils/format"
import { fiscalYearOfRange } from "@/lib/years/year-context"

import { ResourceContent } from "../../_components/resource-content"
import { ResourceHeader } from "../../_components/resource-header"

import { getAvailableYears } from "../annuale/queries"
import { getCorrispettivi } from "./queries"
import { CorrispettiviExportButtons } from "./_components/corrispettivi-export-buttons"
import { CorrispettiviFilters } from "./_components/corrispettivi-filters"
import { CorrispettiviTable } from "./_components/corrispettivi-table"

interface PageProps {
  searchParams: Promise<{
    from?: string
    to?: string
    feeType?: string
    method?: string
  }>
}

const FEE_TYPES: FeeType[] = [
  "ASSOCIATION",
  "MONTHLY",
  "TRIMESTER",
  "STAGE",
  "SHOWCASE_1",
  "SHOWCASE_2",
  "COSTUME",
  "TRIAL_LESSON",
  "OTHER",
]

const METHODS: PaymentMethod[] = [
  "CASH",
  "TRANSFER",
  "POS",
  "SUMUP_LINK",
  "OTHER",
]

function parseDateBoundary(
  iso: string | undefined,
  fallbackIso: string,
  endOfDay: boolean,
): { iso: string; date: Date } {
  if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [y, m, d] = iso.split("-").map(Number)
    const date = new Date(y, m - 1, d, 0, 0, 0, 0)
    if (!Number.isNaN(date.getTime())) {
      if (endOfDay) date.setHours(23, 59, 59, 999)
      return { iso, date }
    }
  }
  return parseDateBoundary(fallbackIso, fallbackIso, endOfDay)
}

// Dall'indirizzo allo schermo senza passare da un orario (il server è in UTC)
function isoToItalian(iso: string): string {
  return iso.split("-").reverse().join("/")
}

function parseFeeType(value: string | undefined): FeeType | undefined {
  if (!value) return undefined
  return FEE_TYPES.includes(value as FeeType)
    ? (value as FeeType)
    : undefined
}

function parseMethod(value: string | undefined): PaymentMethod | undefined {
  if (!value) return undefined
  return METHODS.includes(value as PaymentMethod)
    ? (value as PaymentMethod)
    : undefined
}

export default async function CorrispettiviPage({ searchParams }: PageProps) {
  const resolved = await searchParams

  // Si apre sul mese in corso a Roma. Il server gira in UTC: la fine del mese
  // calcolata lì, letta a Roma, sarebbe il primo del mese dopo.
  const todayIso = todayDateOnly().toISOString().slice(0, 10)
  const month = bilancioPresetRange("mese-corrente", todayIso)
  const { iso: fromIso, date: from } = parseDateBoundary(
    resolved.from,
    month.from,
    false,
  )
  const { iso: toIso, date: to } = parseDateBoundary(
    resolved.to,
    month.to,
    true,
  )

  const feeType = parseFeeType(resolved.feeType)
  const method = parseMethod(resolved.method)

  const [result, fiscalYears] = await Promise.all([
    getCorrispettivi({ from, to, feeType, method }),
    getAvailableYears(),
  ])

  // Come nel Bilancio: scegliere un anno vuol dire il suo 1° gennaio – 31
  // dicembre, e un periodo a cavallo di due anni non ne ha uno da mostrare
  const currentYear = Number(todayIso.slice(0, 4))
  const selectedYear = fiscalYearOfRange({ from: fromIso, to: toIso })
  const yearValues = [
    ...new Set([
      currentYear,
      ...fiscalYears.map((f) => f.year),
      ...(selectedYear !== null ? [selectedYear] : []),
    ]),
  ].sort((a, b) => b - a)

  // Tornando all'anno corrente restano causale e metodo
  const backParams = new URLSearchParams()
  if (feeType) backParams.set("feeType", feeType)
  if (method) backParams.set("method", method)
  const backQuery = backParams.toString()

  return (
    <>
      <ResourceHeader
        breadcrumbs={[{ label: "Corrispettivi" }]}
        title="Registro corrispettivi"
        description="Entrate giorno per giorno. Export per commercialista."
        titleAddon={
          <YearSelector
            kind="fiscal"
            value={selectedYear !== null ? String(selectedYear) : null}
            options={yearValues.map((y) => ({
              value: String(y),
              label: String(y),
            }))}
            apply={{ mode: "calendar-range" }}
            // Nessun anno «di partenza»: qui l'indirizzo pulito è il mese in
            // corso, e scegliere un anno deve dare l'anno intero
            currentValue={null}
          />
        }
        notice={
          <YearNotice
            selected={selectedYear !== null ? String(selectedYear) : null}
            current={String(currentYear)}
            backHref={
              backQuery
                ? `/admin/reports/corrispettivi?${backQuery}`
                : "/admin/reports/corrispettivi"
            }
          />
        }
        action={
          <CorrispettiviExportButtons
            from={fromIso}
            to={toIso}
            feeType={feeType}
            method={method}
            hasData={result.items.length > 0}
          />
        }
      />
      <ResourceContent>
        <div className="flex flex-col gap-4">
          <CorrispettiviFilters
            defaultFrom={fromIso}
            defaultTo={toIso}
            defaultFeeType={feeType}
            defaultMethod={method}
            todayIso={todayIso}
          />
          {result.items.length > 0 ? (
            <p className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-lg border bg-accent/30 px-4 py-3">
              <span className="text-sm">
                Totale dal {isoToItalian(fromIso)} al {isoToItalian(toIso)} ·{" "}
                {result.totals.countItems}{" "}
                {result.totals.countItems === 1 ? "pagamento" : "pagamenti"}
              </span>
              <strong className="font-mono text-xl tabular-nums">
                {formatEuro(result.totals.grandTotalCents)}
              </strong>
            </p>
          ) : null}
          <CorrispettiviTable days={result.days} totals={result.totals} />
        </div>
      </ResourceContent>
    </>
  )
}
