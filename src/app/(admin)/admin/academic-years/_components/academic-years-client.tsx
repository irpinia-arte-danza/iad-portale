"use client"

import * as React from "react"
import {
  CheckCircle2,
  MoreHorizontal,
  Pencil,
  Plus,
  Sparkles,
  Star,
  Trash2,
} from "lucide-react"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  academicYearState,
  suggestAcademicYear,
  yearRestoredTonight,
} from "@/lib/academic-years/academic-year-plan"
import { formatDateShort, formatEuro } from "@/lib/utils/format"
import { callAction } from "@/lib/actions/call-action"

import { deleteAcademicYear, setCurrentAcademicYear } from "../actions"
import { AcademicYearFormDialog } from "./academic-year-form-dialog"
import { StartNewYearDialog } from "./start-new-year-dialog"

type AYRow = {
  id: string
  label: string
  startDate: Date
  endDate: Date
  isCurrent: boolean
  associationFeeCents: number
  monthlyRenewalDay: number
  // Niente collegato: creato per sbaglio, si può eliminare
  canDelete: boolean
  _count: {
    enrollments: number
    payments: number
    lessons: number
  }
}

type Props = {
  years: AYRow[]
  // null = non è il momento di preparare l'anno successivo (vedi
  // canPrepareNextAcademicYear): il tasto non compare
  prepareNext: { label: string } | null
  // Giorno di Roma, dal server
  today: Date
}

const STATE_LABELS = { future: "Futuro", past: "Storico" } as const

export function AcademicYearsClient({ years, prepareNext, today }: Props) {
  const [formOpen, setFormOpen] = React.useState(false)
  const [editingId, setEditingId] = React.useState<string | null>(null)
  const [startNewOpen, setStartNewOpen] = React.useState(false)
  const [makingCurrent, setMakingCurrent] = React.useState<AYRow | null>(null)
  const [deleting, setDeleting] = React.useState<AYRow | null>(null)
  const [busy, setBusy] = React.useState(false)

  const editing =
    editingId !== null ? years.find((y) => y.id === editingId) ?? null : null
  const current = years.find((y) => y.isCurrent) ?? null

  const suggestion = suggestAcademicYear(years, today)
  const restoredTonight = makingCurrent
    ? yearRestoredTonight(years, makingCurrent, today)
    : null
  const currentSummary = current
    ? {
        id: current.id,
        label: current.label,
        enrollmentsCount: current._count.enrollments,
        paymentsCount: current._count.payments,
        lessonsCount: current._count.lessons,
        endDate: current.endDate,
      }
    : null

  function openCreate() {
    setEditingId(null)
    setFormOpen(true)
  }

  function openEdit(id: string) {
    setEditingId(id)
    setFormOpen(true)
  }

  async function onConfirmSetCurrent() {
    if (!makingCurrent) return
    setBusy(true)
    const result = await callAction(() => setCurrentAcademicYear(makingCurrent.id))
    if (result.ok) {
      toast.success(`Anno ${makingCurrent.label} impostato come corrente`)
      setMakingCurrent(null)
    } else {
      toast.error(result.error)
    }
    setBusy(false)
  }

  async function onConfirmDelete() {
    if (!deleting) return
    setBusy(true)
    const result = await callAction(() => deleteAcademicYear(deleting.id))
    if (result.ok) {
      toast.success(`Anno ${deleting.label} eliminato`)
      setDeleting(null)
    } else {
      toast.error(result.error)
    }
    setBusy(false)
  }

  return (
    <div className="space-y-4">
      {!current ? (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-950/30">
          <p className="font-medium text-amber-900 dark:text-amber-100">
            Nessun anno accademico corrente
          </p>
          <p className="text-xs text-amber-800 dark:text-amber-200">
            Imposta un anno come corrente per abilitare iscrizioni, lezioni e
            pagamenti.
          </p>
        </div>
      ) : null}

      {/* Un tasto solo, e solo quando serve: prima "Inizia nuovo anno
          accademico" era sempre lì, anche a ottobre con l'anno appena
          partito. "Nuovo anno" (creare un anno a mano) si usa di rado e sta
          nel menu. */}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {prepareNext ? (
          <Button onClick={() => setStartNewOpen(true)}>
            <Sparkles className="mr-1 h-4 w-4" />
            Prepara il {prepareNext.label}
          </Button>
        ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon" aria-label="Altre azioni">
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={openCreate}>
              <Plus className="h-4 w-4" />
              Nuovo anno
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Anno</TableHead>
              <TableHead>Periodo</TableHead>
              <TableHead className="hidden md:table-cell">Contributo</TableHead>
              <TableHead className="hidden md:table-cell text-center">
                Iscrizioni
              </TableHead>
              <TableHead className="hidden lg:table-cell text-center">
                Lezioni
              </TableHead>
              <TableHead>Stato</TableHead>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {years.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="py-8 text-center text-sm text-muted-foreground"
                >
                  Nessun anno accademico configurato.
                </TableCell>
              </TableRow>
            ) : (
              years.map((y) => {
                const state = academicYearState(y, today)
                return (
                  <TableRow key={y.id}>
                    <TableCell className="font-mono">{y.label}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDateShort(y.startDate)} –{" "}
                      {formatDateShort(y.endDate)}
                    </TableCell>
                    <TableCell className="hidden md:table-cell font-mono text-sm">
                      {formatEuro(y.associationFeeCents)}
                    </TableCell>
                    <TableCell className="hidden md:table-cell text-center">
                      {y._count.enrollments}
                    </TableCell>
                    <TableCell className="hidden lg:table-cell text-center">
                      {y._count.lessons}
                    </TableCell>
                    <TableCell>
                      {state === "current" ? (
                        <Badge className="gap-1">
                          <CheckCircle2 className="h-3 w-3" />
                          Corrente
                        </Badge>
                      ) : (
                        <Badge variant={state === "future" ? "secondary" : "outline"}>
                          {STATE_LABELS[state]}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Azioni anno"
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => openEdit(y.id)}>
                            <Pencil className="mr-2 h-4 w-4" />
                            Modifica
                          </DropdownMenuItem>
                          {!y.isCurrent ? (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={() => setMakingCurrent(y)}
                              >
                                <Star className="mr-2 h-4 w-4" />
                                Imposta come corrente
                              </DropdownMenuItem>
                            </>
                          ) : null}
                          {y.canDelete ? (
                            <DropdownMenuItem
                              className="text-destructive focus:text-destructive"
                              onClick={() => setDeleting(y)}
                            >
                              <Trash2 className="mr-2 h-4 w-4" />
                              Elimina
                            </DropdownMenuItem>
                          ) : null}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
      </div>

      <AcademicYearFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        mode={editing ? "edit" : "create"}
        yearId={editing?.id}
        defaults={
          editing
            ? {
                label: editing.label,
                startDate: new Date(editing.startDate),
                endDate: new Date(editing.endDate),
                associationFeeEur: editing.associationFeeCents / 100,
                monthlyRenewalDay: editing.monthlyRenewalDay,
              }
            : suggestion
        }
      />

      <StartNewYearDialog
        open={startNewOpen}
        onOpenChange={setStartNewOpen}
        current={currentSummary}
        suggestedLabel={suggestion.label}
        suggestedStart={suggestion.startDate}
        suggestedEnd={suggestion.endDate}
        suggestedFeeEur={suggestion.associationFeeEur}
        suggestedRenewalDay={suggestion.monthlyRenewalDay}
      />

      <AlertDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminare il {deleting?.label}?</AlertDialogTitle>
            <AlertDialogDescription>
              Non ha iscrizioni né rate. Si elimina subito e non passa dal
              Cestino: se serve, si ricrea da «Nuovo anno».
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Annulla</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                // Il riquadro si chiude quando l'eliminazione è riuscita
                event.preventDefault()
                void onConfirmDelete()
              }}
              disabled={busy}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {busy ? "Eliminazione..." : "Elimina"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={makingCurrent !== null}
        onOpenChange={(open) => {
          if (!open) setMakingCurrent(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Impostare {makingCurrent?.label} come anno corrente?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Genitori e insegnanti vedranno i dati di questo anno, e le nuove
              iscrizioni ai corsi finiranno qui.
              {restoredTonight
                ? ` Vale solo per oggi: stanotte torna corrente il ${restoredTonight.label}, che è l'anno in corso.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Annulla</AlertDialogCancel>
            <AlertDialogAction
              onClick={onConfirmSetCurrent}
              disabled={busy}
            >
              {busy ? "Salvataggio..." : "Imposta come corrente"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
