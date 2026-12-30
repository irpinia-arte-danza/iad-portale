import Link from "next/link"

import { YearNotice } from "@/components/year-notice"
import { YearSelector } from "@/components/year-selector"
import { bilancioPresetRange } from "@/lib/bilancio/periods"
import { calendarYearRange, fiscalYearOfRange } from "@/lib/years/year-context"
import { todayDateOnly } from "@/lib/utils/date-only"

import { ResourceContent } from "../../_components/resource-content"
import { ResourceHeader } from "../../_components/resource-header"

import { getAvailableYears } from "../annuale/queries"
import { getBilancio } from "./queries"
import { BilancioEntrateSection } from "./_components/bilancio-entrate-section"
import { BilancioFilters } from "./_components/bilancio-filters"
import { BilancioSummary } from "./_components/bilancio-summary"
import { BilancioTrendChart } from "./_components/bilancio-trend-chart"
import { BilancioUsciteSection } from "./_components/bilancio-uscite-section"

interface PageProps {
  searchParams: Promise<{
    from?: string
    to?: string
  }>
}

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

export default async function BilancioPage({ searchParams }: PageProps) {
  const resolved = await searchParams

  // Senza periodo nell'URL si apre sull'anno fiscale, calcolato sul giorno
  // di Roma con la stessa funzione dei chip: così il chip "Anno fiscale"
  // risulta acceso anche nei minuti dopo la mezzanotte di Capodanno, quando
  // per il server (UTC) è ancora l'anno prima
  const todayIso = todayDateOnly().toISOString().slice(0, 10)
  const fiscalYear = bilancioPresetRange("anno-fiscale", todayIso)

  const { iso: fromIso, date: from } = parseDateBoundary(
    resolved.from,
    fiscalYear.from,
    false,
  )
  const { iso: toIso, date: to } = parseDateBoundary(
    resolved.to,
    fiscalYear.to,
    true,
  )

  const [result, fiscalYears] = await Promise.all([
    getBilancio({ from, to }),
    getAvailableYears(),
  ])

  // L'anno fiscale del periodo scelto: il Bilancio ragiona per periodo, e
  // scegliere un anno vuol dire scegliere il suo 1° gennaio – 31 dicembre.
  // Un periodo a cavallo di due anni non ha un anno solo da mostrare.
  const currentFiscalYear = Number(todayIso.slice(0, 4))
  const selectedFiscalYear = fiscalYearOfRange({ from: fromIso, to: toIso })
  const yearValues = [
    ...new Set([
      currentFiscalYear,
      ...fiscalYears.map((f) => f.year),
      ...(selectedFiscalYear !== null ? [selectedFiscalYear] : []),
    ]),
  ].sort((a, b) => b - a)

  // A gennaio l'anno nuovo è vuoto, e una pagina di zeri sembra un guasto: si
  // resta sull'anno corrente ma si dice perché, col precedente a un tocco
  const wholeCurrentYear =
    fromIso === fiscalYear.from && toIso === fiscalYear.to
  const previousYear = currentFiscalYear - 1
  const showPreviousYear =
    wholeCurrentYear &&
    result.totals.countEntrate + result.totals.countUscite === 0 &&
    fiscalYears.some((f) => f.year === previousYear && f.hasData)
  const previousRange = calendarYearRange(previousYear)

  return (
    <>
      <ResourceHeader
        breadcrumbs={[{ label: "Bilancio" }]}
        title="Bilancio"
        description="Entrate, uscite e avanzo di gestione del periodo."
        titleAddon={
          <YearSelector
            kind="fiscal"
            value={
              selectedFiscalYear !== null ? String(selectedFiscalYear) : null
            }
            options={yearValues.map((y) => ({
              value: String(y),
              label: String(y),
            }))}
            apply={{ mode: "calendar-range" }}
            currentValue={String(currentFiscalYear)}
          />
        }
        notice={
          <YearNotice
            selected={
              selectedFiscalYear !== null ? String(selectedFiscalYear) : null
            }
            current={String(currentFiscalYear)}
            backHref="/admin/reports/bilancio"
          />
        }
      />
      <ResourceContent>
        <div className="flex flex-col gap-6">
          <BilancioFilters
            from={fromIso}
            to={toIso}
            todayIso={todayIso}
          />
          {showPreviousYear ? (
            <p className="flex flex-wrap items-center gap-x-2 rounded-md border bg-muted/40 px-3 text-sm">
              <span>Il {currentFiscalYear} non ha ancora movimenti</span>
              <span aria-hidden>·</span>
              <Link
                href={`/admin/reports/bilancio?from=${previousRange.from}&to=${previousRange.to}`}
                className="inline-flex min-h-11 items-center font-medium underline underline-offset-4"
              >
                Vedi il {previousYear}
              </Link>
            </p>
          ) : null}
          <BilancioSummary totals={result.totals} />
          <BilancioTrendChart data={result.monthly} />
          <div className="grid gap-6 xl:grid-cols-2">
            <BilancioEntrateSection
              entries={result.entrateByType}
              totalCents={result.totals.entrateCents}
            />
            <BilancioUsciteSection
              entries={result.usciteByType}
              totalCents={result.totals.usciteCents}
            />
          </div>
        </div>
      </ResourceContent>
    </>
  )
}

