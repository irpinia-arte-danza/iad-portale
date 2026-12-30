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

// Il valore del selettore quando non si è scelto un anno
const ALL_YEARS = "tutti"

function parseStato(value: string | undefined): ScadenzeStatoFilter {
  if (
    value === "NON_SOLLECITATE" ||
    value === "IN_SCADENZA_7GG" ||
    value === "TUTTE"
  ) {
    return value
  }
  // Si apre su chi è in ritardo: è lo stesso elenco del contatore nel menu
  return "IN_RITARDO"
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
  // Senza una scelta si vedono tutti gli anni: menu e dashboard contano ogni
  // rata in ritardo, e a settembre quelle di giugno non devono sparire
  const academicYearId = requestedAyId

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
  // L'indirizzo dell'anno corrente: gli stessi filtri, con quell'anno
  const backParams = new URLSearchParams()
  for (const [key, value] of Object.entries(resolved)) {
    if (key !== "academicYearId" && typeof value === "string" && value) {
      backParams.set(key, value)
    }
  }
  if (currentAY) backParams.set("academicYearId", currentAY.id)
  const backQuery = backParams.toString()

  // Quello che restringe l'elenco oltre allo stato: se resta vuoto lo si dice
  // per nome, invece di «Nessuna scadenza aperta»
  const activeFilters: ActiveFilter[] = []
  const courseName = courses.find((c) => c.id === courseId)?.name
  if (courseId) {
    activeFilters.push({ label: courseName ?? "Corso", param: "courseId" })
  }
  if (academicYearId) {
    activeFilters.push({
      label: `Anno ${selectedAyLabel ?? "scelto"}`,
      param: "academicYearId",
    })
  }
  const searching = search !== undefined && isSearchable(search)
  // Da solo lo stato ha il suo messaggio («Nessuna rata in ritardo»); insieme
  // a una ricerca o a un altro filtro va detto che si guarda solo lì.
  // Toglierlo vuol dire passare a «Tutte»
  const restricted = searching || activeFilters.length > 0
  if (restricted && stato !== "TUTTE") {
    activeFilters.push({
      label: SCADENZE_STATO_LABELS[stato],
      param: "stato",
      clearedValue: "TUTTE",
    })
  }
  const backHref = backQuery ? `/admin/scadenze?${backQuery}` : "/admin/scadenze"

  return (
    <>
      <ResourceHeader
        breadcrumbs={[{ label: "Scadenze" }]}
        title="Scadenze"
        description="Contributi aperti: in ritardo, in scadenza nei prossimi 7 giorni, o tutti. Si sollecita solo chi è in ritardo."
        titleAddon={
          <YearSelector
            kind="academic"
            value={academicYearId ?? ALL_YEARS}
            options={[
              { value: ALL_YEARS, label: "tutti" },
              ...academicYears.map((ay) => ({
                value: ay.id,
                label: ay.label,
              })),
            ]}
            apply={{ mode: "param", name: "academicYearId" }}
            currentValue={ALL_YEARS}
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
            {scadenze.length === 0 && restricted ? (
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
