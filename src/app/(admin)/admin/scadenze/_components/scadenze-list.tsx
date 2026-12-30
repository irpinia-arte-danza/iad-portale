"use client"

import { unstable_rethrow } from "next/navigation"
import { useMemo, useState } from "react"
import { Download, X } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { useOpenScheduleSettle } from "@/app/(admin)/admin/athletes/_components/schedule-settle-provider"
import { ScheduleAmountDialog } from "@/app/(admin)/admin/athletes/_components/schedule-amount-dialog"
import { selectionLabel } from "@/lib/scadenze/payer-grouping"
import { SCADENZE_EMPTY } from "@/lib/scadenze/stato-labels"
import { canRemind } from "@/lib/scadenze/still-due"
import { formatEuro } from "@/lib/utils/format"
import { generateCSV } from "@/lib/utils/csv"
import { callAction } from "@/lib/actions/call-action"
import { logError } from "@/lib/logging/log-error"
import { useActionPending } from "@/lib/actions/use-action-pending"

import { getScadenzeCSVData, type ReminderPreselect } from "../actions"
import type { ScadenzaWithDetails, ScadenzeStatoFilter } from "../queries"
import { ScadenzaRow } from "./scadenza-row"
import { SendReminderDialog } from "./send-reminder-dialog"

interface ScadenzeListProps {
  scadenze: ScadenzaWithDetails[]
  stato: ScadenzeStatoFilter
}

function csvFilename() {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, "0")
  const d = String(now.getDate()).padStart(2, "0")
  return `scadenze-aperte_${y}-${m}-${d}.csv`
}

// Chiave della famiglia, come la usa il sollecito di gruppo
function payerItems(rows: ScadenzaWithDetails[]) {
  return rows.map((s) => ({
    scheduleId: s.id,
    parentId: s.contact?.parentId ?? null,
    athleteId: s.athlete.id,
  }))
}

export function ScadenzeList({ scadenze, stato }: ScadenzeListProps) {
  const openSettle = useOpenScheduleSettle()
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [isExporting, startExportTransition] = useActionPending()
  // Dalla riga: tutta la famiglia già spuntata. Dalla selezione: solo le scelte
  const [reminder, setReminder] = useState<{
    ids: string[]
    preselect: ReminderPreselect
  }>({ ids: [], preselect: "FAMILY" })
  const [reminderOpen, setReminderOpen] = useState(false)
  // Un dialog solo per tutta la lista, non uno per riga (§17.38)
  const [amountTarget, setAmountTarget] = useState<ScadenzaWithDetails | null>(
    null,
  )

  const allIds = useMemo(() => scadenze.map((s) => s.id), [scadenze])
  const selectedRows = useMemo(
    () => scadenze.filter((s) => selected.has(s.id)),
    [scadenze, selected],
  )
  const selectedTotal = selectedRows.reduce((sum, s) => sum + s.amountCents, 0)

  // Si lavora solo sulle righe che si vedono: `selected` può contenere ancora
  // una rata appena incassata, che dall'elenco è uscita
  const selectedIds = selectedRows.map((s) => s.id)

  // Si seleziona per sollecitare: le rate non scadute restano fuori
  const remindableIds = useMemo(
    () => scadenze.filter((s) => canRemind(s)).map((s) => s.id),
    [scadenze],
  )
  const allChecked =
    remindableIds.length > 0 && selectedRows.length === remindableIds.length
  const headerChecked: boolean | "indeterminate" = allChecked
    ? true
    : selectedRows.length > 0
      ? "indeterminate"
      : false

  function toggleOne(id: string, checked: boolean) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })
  }

  function openReminderFor(ids: string[], preselect: ReminderPreselect) {
    if (ids.length === 0) return
    setReminder({ ids, preselect })
    setReminderOpen(true)
  }

  function exportCsv(ids: string[]) {
    startExportTransition(async () => {
      try {
        const exported = await callAction(async () => ({
          ok: true as const,
          csv: await getScadenzeCSVData(ids),
        }))
        if (!exported.ok) {
          toast.error(exported.error)
          return
        }
        const { headers, rows } = exported.csv
        if (headers.length === 0) {
          toast.error("Nessun dato da esportare")
          return
        }
        generateCSV(headers, rows, csvFilename())
        toast.success(
          `Esportate ${rows.length} ${rows.length === 1 ? "scadenza" : "scadenze"}`,
        )
      } catch (err) {
        unstable_rethrow(err)
        logError("[scadenze] export", err)
        toast.error("Export fallito")
      }
    })
  }

  if (scadenze.length === 0) {
    return (
      <div className="rounded-lg border border-dashed p-12 text-center">
        <div className="text-4xl">✨</div>
        <h3 className="mt-3 text-base font-medium">
          {SCADENZE_EMPTY[stato].title}
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">
          {SCADENZE_EMPTY[stato].text}
        </p>
      </div>
    )
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {remindableIds.length > 0 ? (
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <Checkbox
              checked={headerChecked}
              onCheckedChange={(c) =>
                setSelected(c === true ? new Set(remindableIds) : new Set())
              }
              className="size-5"
            />
            {remindableIds.length === scadenze.length
              ? "Seleziona tutte"
              : "Seleziona quelle in ritardo"}{" "}
            ({remindableIds.length})
          </label>
        ) : (
          <p className="text-sm text-muted-foreground">
            {scadenze.length === 1 ? "1 rata" : `${scadenze.length} rate`} non
            ancora {scadenze.length === 1 ? "scaduta" : "scadute"}: si incassano,
            non si sollecitano.
          </p>
        )}
        <Button
          variant="outline"
          size="sm"
          className="h-11"
          onClick={() => exportCsv(allIds)}
          disabled={isExporting}
        >
          <Download className="h-4 w-4" />
          Esporta tutto
        </Button>
      </div>

      <ul className="rounded-md border">
        {scadenze.map((s) => (
          <ScadenzaRow
            key={s.id}
            scadenza={s}
            remindable={remindableIds.includes(s.id)}
            // Dove le righe sono miste lo spazio dei tasti resta, o importi
            // e date non si incolonnano
            keepReminderSpace={remindableIds.length > 0}
            selected={selected.has(s.id)}
            onSelectedChange={(checked) => toggleOne(s.id, checked)}
            onSollecita={() => openReminderFor([s.id], "FAMILY")}
            onEditAmount={() => setAmountTarget(s)}
            onIncassa={() =>
              openSettle({
                id: s.id,
                feeType: s.feeType,
                courseEnrollmentId: s.courseEnrollmentId,
                courseName:
                  s.course?.name ?? s.notes ?? "Contributo di iscrizione",
                dueDate: s.dueDate,
                amountCents: s.amountCents,
                athlete: s.athlete,
              })
            }
          />
        ))}
      </ul>

      {selectedRows.length > 0 && (
        <div className="sticky bottom-4 z-10 mx-auto flex w-full max-w-3xl flex-col gap-3 rounded-lg border bg-background/95 p-3 shadow-lg backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-0.5">
            <span className="text-sm font-medium">
              {selectionLabel(payerItems(selectedRows))}
            </span>
            <span className="font-mono text-xs text-muted-foreground">
              {formatEuro(selectedTotal)} totale
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              className="h-11 flex-1 sm:flex-none"
              onClick={() => openReminderFor(selectedIds, "GIVEN")}
            >
              Anteprima e sollecita
            </Button>
            <Button
              variant="outline"
              size="icon"
              className="h-11 w-11"
              onClick={() => exportCsv(selectedIds)}
              disabled={isExporting}
              aria-label="Esporta la selezione in CSV"
            >
              <Download className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-11 w-11"
              onClick={() => setSelected(new Set())}
              aria-label="Annulla la selezione"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      <SendReminderDialog
        open={reminderOpen}
        onOpenChange={setReminderOpen}
        scheduleIds={reminder.ids}
        preselect={reminder.preselect}
        onSent={() => setSelected(new Set())}
      />

      {amountTarget ? (
        <ScheduleAmountDialog
          open
          onOpenChange={(open) => {
            if (!open) setAmountTarget(null)
          }}
          schedule={{
            id: amountTarget.id,
            courseName:
              amountTarget.course?.name ??
              amountTarget.notes ??
              "Contributo di iscrizione",
            dueDate: amountTarget.dueDate,
            amountCents: amountTarget.amountCents,
          }}
          reference={
            amountTarget.course && amountTarget.feeType === "MONTHLY"
              ? {
                  amountCents: amountTarget.course.monthlyFeeCents,
                  label: "quota del corso",
                }
              : null
          }
          onSuccess={() => setAmountTarget(null)}
        />
      ) : null}
    </>
  )
}
