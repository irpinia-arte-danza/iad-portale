import { redirect } from "next/navigation"

import { NoResults } from "@/components/lists/no-results"
import { YearNotice } from "@/components/year-notice"
import { YearSelector } from "@/components/year-selector"
import { todayInRome } from "@/lib/receipts/numbering"
import { isSearchable } from "@/lib/search/person-search"
import { getDailyEmailQuota } from "@/lib/resend/daily-quota"
import { formatEuro } from "@/lib/utils/format"

import {
  ListPagination,
  pageHref,
  parsePageParam,
} from "../_components/list-pagination"
import { ListSearch } from "../_components/list-search"
import { ResourceContent } from "../_components/resource-content"
import { ResourceHeader } from "../_components/resource-header"

import {
  listReceiptYears,
  listReceipts,
  RECEIPTS_PAGE_SIZE,
  parseReceiptDeliveryFilter,
} from "./queries"
import { RECEIPT_FILTER_LABELS } from "./_components/receipt-filter-labels"
import { ReceiptsFilters } from "./_components/receipts-filters"
import { ReceiptsList } from "./_components/receipts-list"

const RECEIPTS_PATH = "/admin/receipts"

interface PageProps {
  searchParams: Promise<{
    year?: string
    stato?: string
    search?: string
    page?: string
  }>
}

function parseYear(value: string | undefined, fallback: number): number {
  const year = Number.parseInt(value ?? "", 10)
  return Number.isInteger(year) && year >= 2020 && year <= 2100 ? year : fallback
}

export default async function ReceiptsPage({ searchParams }: PageProps) {
  const resolved = await searchParams
  const currentYear = todayInRome().getUTCFullYear()
  const year = parseYear(resolved.year, currentYear)
  const search = resolved.search ?? ""
  const searching = isSearchable(search)
  // Chi cerca una ricevuta la vuole trovare, consegnata o no: senza un filtro
  // scelto si cerca fra tutte
  const stato =
    searching && !resolved.stato
      ? "tutte"
      : parseReceiptDeliveryFilter(resolved.stato)
  const page = parsePageParam(resolved.page)
  // Le ricevute da consegnare sono di qualunque anno: il selettore non
  // avrebbe effetto, quindi compare solo con gli altri filtri
  // effetto anche cercando: si cerca in tutti gli anni
  const allYears = stato === "da-consegnare" || searching

  const [{ items, totalCount, totalPages, counts, summary }, years, quota] = await Promise.all([
    listReceipts({ year, stato, search, page }),
    listReceiptYears(),
    getDailyEmailQuota(),
  ])

  // Parametri da conservare nei link di pagina
  const params: Record<string, string> = {}
  if (resolved.stato) params.stato = resolved.stato
  if (resolved.year) params.year = String(year)
  if (search) params.search = search

  // Pagina oltre la fine (link vecchio, ricevute appena consegnate)
  if (page > totalPages) redirect(pageHref(RECEIPTS_PATH, params, totalPages))

  // L'indirizzo dell'anno corrente: lo stesso, senza ?year
  const backParams = new URLSearchParams()
  if (resolved.stato) backParams.set("stato", resolved.stato)
  if (search) backParams.set("search", search)
  const backQuery = backParams.toString()
  const yearOptions = (years.includes(year) ? years : [year, ...years]).map(
    (y) => ({ value: String(y), label: String(y) }),
  )

  return (
    <>
      <ResourceHeader
        breadcrumbs={[{ label: "Ricevute" }]}
        title="Ricevute"
        description="Registro delle ricevute emesse, dalla più recente. Le ricevute annullate restano nell'elenco con il loro numero."
        titleAddon={
          allYears ? null : (
            <YearSelector
              kind="fiscal"
              value={String(year)}
              options={yearOptions}
              apply={{ mode: "param", name: "year" }}
              currentValue={String(currentYear)}
            />
          )
        }
        notice={
          allYears ? null : (
            <YearNotice
              selected={String(year)}
              current={String(currentYear)}
              backHref={
                backQuery ? `${RECEIPTS_PATH}?${backQuery}` : RECEIPTS_PATH
              }
            />
          )
        }
      />
      <ResourceContent>
        <div className="flex flex-col gap-4">
          <ListSearch placeholder="Allieva, genitore o numero" />
          <ReceiptsFilters
            stato={stato}
            counts={counts}
          />

          {searching ? (
            <p className="text-sm text-muted-foreground">
              Risultati fra le ricevute di tutti gli anni.
            </p>
          ) : allYears ? (
            <p className="text-sm text-muted-foreground">
              Ricevute non ancora consegnate, di qualunque anno. Gli altri
              filtri mostrano solo il {year}: l&apos;anno si cambia da lì.
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              {year}:{" "}
              <strong className="text-foreground">{summary.validCount}</strong>{" "}
              {summary.validCount === 1 ? "ricevuta valida" : "ricevute valide"}{" "}
              per{" "}
              <strong className="font-mono text-foreground">
                {formatEuro(summary.validAmountCents)}
              </strong>
              {summary.cancelledCount > 0
                ? ` · ${summary.cancelledCount} ${summary.cancelledCount === 1 ? "annullata" : "annullate"}`
                : ""}
            </p>
          )}

          {items.length === 0 && searching ? (
            <NoResults
              search={search}
              filters={
                stato === "tutte"
                  ? []
                  : [{ label: RECEIPT_FILTER_LABELS[stato], param: "stato" }]
              }
            />
          ) : (
            <ReceiptsList
              // Pagina o filtro nuovi: la selezione riparte da zero
              key={`${stato}|${year}|${search}|${page}`}
              items={items}
              quota={quota}
              showYear={allYears}
              paged={totalPages > 1}
            />
          )}
          <ListPagination
            basePath={RECEIPTS_PATH}
            params={params}
            page={page}
            pageSize={RECEIPTS_PAGE_SIZE}
            totalCount={totalCount}
            noun={{ singular: "ricevuta", plural: "ricevute" }}
          />
        </div>
      </ResourceContent>
    </>
  )
}
