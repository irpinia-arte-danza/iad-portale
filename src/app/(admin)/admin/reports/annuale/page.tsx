import { ResourceContent } from "../../_components/resource-content"
import { ResourceHeader } from "../../_components/resource-header"

import {
  AnnualExportForm,
  type AnnualExportYearOption,
} from "./_components/annual-export-form"
import { todayDateOnly } from "@/lib/utils/date-only"
import { getReconciliation, missingReceiptHref } from "@/lib/receipts/reconciliation"
import { defaultExportYear } from "@/lib/years/year-context"

import { getAvailableYears } from "./queries"

export default async function AnnualExportPage() {
  const years = await getAvailableYears()

  const reconciliations = await Promise.all(
    years.map((y) => getReconciliation(y.year)),
  )

  const options: AnnualExportYearOption[] = years.map((y, i) => ({
    year: y.year,
    isCurrent: y.isCurrent,
    isClosed: y.isClosed,
    hasData: y.hasData,
    reconciliation: reconciliations[i],
    missingHref: missingReceiptHref(y.year),
  }))

  return (
    <>
      <ResourceHeader
        breadcrumbs={[{ label: "Export annuale" }]}
        title="Export annuale commercialista"
        description="Archivio ZIP con corrispettivi, spese, bilancio e ricevute di un anno fiscale."
      />
      <ResourceContent>
        <div className="flex flex-col gap-6">
          <AnnualExportForm
            years={options}
            defaultYear={defaultExportYear(
              options.map((o) => o.year),
              todayDateOnly().toISOString().slice(0, 10),
            )}
          />
        </div>
      </ResourceContent>
    </>
  )
}
