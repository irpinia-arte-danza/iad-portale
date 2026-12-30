import { NoResults, type ActiveFilter } from "@/components/lists/no-results"
import { isSearchable } from "@/lib/search/person-search"
import { ScheduleSettleProvider } from "@/app/(admin)/admin/athletes/_components/schedule-settle-provider"

import { ListSearch } from "../_components/list-search"
import { ResourceContent } from "../_components/resource-content"
import { ResourceHeader } from "../_components/resource-header"
import {
  listAthletesWithRelations,
  listOpenSchedulesByAthlete,
} from "../payments/queries"

import {
  getCurrentAcademicYear,
  getScadenze,
  getScadenzeCounts,
  listAcademicYearsForFilter,
  listCoursesForFilter,
  type ScadenzeFilter,
  type ScadenzeSort,
  type ScadenzeStatoFilter,
} from "./queries"
import { YearNotice } from "@/components/year-notice"
import { YearSelector } from "@/components/year-selector"

import { SCADENZE_STATO_LABELS } from "@/lib/scadenze/stato-labels"
import { ScadenzeFilters } from "./_components/scadenze-filters"
import { ScadenzeList } from "./_components/scadenze-list"

interface PageProps {
  searchParams: Promise<{
    stato?: string
    courseId?: string
    academicYearId?: string
    search?: string
    sortBy?: string
  }>
}

function parseStato(value: string | undefined): ScadenzeStatoFilter {
  if (
    value === "IN_RITARDO" ||
    value === "IN_SCADENZA_7GG" ||
    value === "TUTTE"
  ) {
    return value
  }
  return "DEFAULT"
}

function parseSort(value: string | undefined): ScadenzeSort {
  if (value === "dueDate_desc" || value === "amount_desc") return value
  return "dueDate_asc"
}

export default async function ScadenzePage({ searchParams }: PageProps) {
  const resolved = await searchParams
  const stato = parseStato(resolved.stato)
  const sortBy = parseSort(resolved.sortBy)
  const courseId = resolved.courseId?.trim() || undefined
  const search = resolved.search?.trim() || undefined

  const [courses, academicYears, currentAY] = await Promise.all([
    listCoursesForFilter(),
    listAcademicYearsForFilter(),
    getCurrentAcademicYear(),
  ])

  const requestedAyId = resolved.academicYearId?.trim() || undefined
  const academicYearId = requestedAyId ?? currentAY?.id

  const filter: ScadenzeFilter = {
    stato,
    courseId,
    academicYearId,
    search,
    sortBy,
  }

  // I dati del form di incasso: lo stesso dialog della scheda allieva si
  // apre qui, con la rata già spuntata
  const [scadenze, counts, athletesForPaymentForm, openSchedulesByAthlete] =
    await Promise.all([
      getScadenze(filter),
      getScadenzeCounts({ courseId, academicYearId, search, sortBy }),
      listAthletesWithRelations(),
      listOpenSchedulesByAthlete(),
    ])

  const selectedAyLabel =
    academicYears.find((ay) => ay.id === academicYearId)?.label ?? null
  // L'indirizzo dell'anno corrente: gli stessi filtri, senza l'anno
  const backParams = new URLSearchParams()
  for (const [key, value] of Object.entries(resolved)) {
    if (key !== "academicYearId" && typeof value === "string" && value) {
      backParams.set(key, value)
    }
  }
  const backQuery = backParams.toString()

  // Quello che restringe l'elenco oltre allo stato: se resta vuoto lo si dice
  // per nome, invece di «Nessuna scadenza aperta»
  const activeFilters: ActiveFilter[] = []
  // «Tutte» non restringe niente: lì «Nessuna scadenza aperta» è vero
  if (stato === "IN_RITARDO" || stato === "IN_SCADENZA_7GG") {
    activeFilters.push({ label: SCADENZE_STATO_LABELS[stato], param: "stato" })
  }
  const courseName = courses.find((c) => c.id === courseId)?.name
  if (courseId) {
    activeFilters.push({ label: courseName ?? "Corso", param: "courseId" })
  }
  if (academicYearId !== currentAY?.id) {
    activeFilters.push({
      label: `Anno ${selectedAyLabel ?? "scelto"}`,
      param: "academicYearId",
    })
  }
  const searching = search !== undefined && isSearchable(search)
  const backHref = backQuery ? `/admin/scadenze?${backQuery}` : "/admin/scadenze"

  return (
    <>
      <ResourceHeader
        breadcrumbs={[{ label: "Scadenze" }]}
        title="Scadenze"
        description="Contributi aperti: in ritardo, in scadenza nei prossimi 7 giorni, o tutti."
        titleAddon={
          <YearSelector
            kind="academic"
            value={academicYearId ?? null}
            options={academicYears.map((ay) => ({
              value: ay.id,
              label: ay.label,
            }))}
            apply={{ mode: "param", name: "academicYearId" }}
            currentValue={currentAY?.id ?? null}
          />
        }
        notice={
          <YearNotice
            selected={selectedAyLabel}
            current={currentAY?.label ?? null}
            backHref={backHref}
          />
        }
      />
      <ResourceContent>
        <ScheduleSettleProvider
          athletesForPaymentForm={athletesForPaymentForm}
          openSchedulesByAthlete={openSchedulesByAthlete}
        >
          <div className="flex flex-col gap-4">
            <ScadenzeFilters
              stato={stato}
              courseId={courseId}
              sortBy={sortBy}
              courses={courses}
              counts={counts}
            />
            <ListSearch placeholder="Cerca allieva o genitore…" />
            {/* La chiave azzera la selezione quando cambia l'elenco: non deve
                restare spuntata una rata che non si vede più */}
            {scadenze.length === 0 && (searching || activeFilters.length > 0) ? (
              <NoResults
                search={searching ? search : ""}
                filters={activeFilters}
              />
            ) : (
              <ScadenzeList
                key={[stato, courseId, academicYearId, search].join("|")}
                scadenze={scadenze}
                stato={stato}
              />
            )}
          </div>
        </ScheduleSettleProvider>
      </ResourceContent>
    </>
  )
}
