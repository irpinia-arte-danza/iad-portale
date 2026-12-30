import Link from "next/link"

import type { AmountCount, Reconciliation } from "@/lib/receipts/reconciliation"
import { formatEuro } from "@/lib/utils/format"

// Entrate e ricevute dell'anno a confronto, prima di mandare lo ZIP: quello
// che manca ha il suo elenco, e le righe a cavallo d'anno si dicono solo se
// ci sono.
export function ReconciliationNote({
  data,
  missingHref,
}: {
  data: Reconciliation
  missingHref: string
}) {
  const { year } = data
  const amount = (part: AmountCount) => `${part.count} (${formatEuro(part.cents)})`

  return (
    <div className="space-y-1 rounded-md border bg-muted/40 p-3 text-sm">
      <p>
        Entrate {year}: <strong>{formatEuro(data.income.cents)}</strong> · Ricevute
        emesse: <strong>{formatEuro(data.receipts.cents)}</strong> · Pagamenti senza
        ricevuta: <strong>{amount(data.missing)}</strong>
        {data.missing.count > 0 ? (
          <>
            {" · "}
            <Link
              href={missingHref}
              className="inline-flex min-h-11 items-center font-medium underline underline-offset-4"
            >
              Vedi
            </Link>
          </>
        ) : null}
      </p>
      {data.receiptedElsewhere.count > 0 ? (
        <p className="text-muted-foreground">
          Pagamenti {year} con la ricevuta emessa in un altro anno:{" "}
          {amount(data.receiptedElsewhere)}
        </p>
      ) : null}
      {data.forOtherYears.count > 0 ? (
        <p className="text-muted-foreground">
          Ricevute {year} per pagamenti di un altro anno: {amount(data.forOtherYears)}
        </p>
      ) : null}
      {data.unexplainedCents !== 0 ? (
        <p className="text-status-fix">
          Differenza da controllare: {formatEuro(data.unexplainedCents)}
        </p>
      ) : null}
    </div>
  )
}
