"use client"

import { useEffect, useState } from "react"
import { useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AlertTriangle, Loader2, Plus } from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"

import { enrollmentPreview } from "@/lib/fees/enrollment-preview"
import {
  academicYearDueDates,
  monthKey,
  monthlyDueDates,
} from "@/lib/fees/monthly-due-dates"
import {
  firstMonthWaiverReason,
  LATE_ENROLLMENT_AFTER_DAY,
  needsFirstMonthChoice,
  type FirstMonthChoiceKind,
} from "@/lib/fees/first-month"
import {
  alreadyPaidMonths,
  alreadyPaidWaiverReason,
  monthOfDueDate,
  type PaidMonth,
} from "@/lib/fees/already-paid-months"
import {
  enrollmentCreateSchema,
  type EnrollmentCreateValues,
} from "@/lib/schemas/enrollment"
import { COURSE_TYPE_LABELS } from "@/lib/schemas/course"
import { toDateOnly, todayDateOnly } from "@/lib/utils/date-only"
import { formatDateShort, formatEuro, formatMeseIt } from "@/lib/utils/format"
import { callAction } from "@/lib/actions/call-action"
import { useActionPending } from "@/lib/actions/use-action-pending"
import { useFormErrorGuide } from "@/lib/forms/use-form-error-guide"

import { createEnrollment } from "../enrollments-actions"

export type ActiveCourse = {
  id: string
  name: string
  type: keyof typeof COURSE_TYPE_LABELS
  monthlyFeeCents: number
}

// Anno accademico corrente: serve all'anteprima di rate e quota associativa
export type EnrollmentAcademicYear = {
  label: string
  startDate: Date
  monthlyRenewalDay: number
  associationFeeCents: number
}

interface EnrollCourseDialogProps {
  athleteId: string
  activeCourses: ActiveCourse[]
  currentAcademicYear: EnrollmentAcademicYear | null
  // L'allieva ha già la quota associativa dell'anno corrente
  hasAssociationFee: boolean
  enrolledCourseIds: string[]
  // Rate mensili dell'anno già pagate sugli altri corsi dell'allieva
  paidMonths: PaidMonth[]
  // Bottone di apertura alternativo: il blocco "Da completare" apre questo
  // stesso dialog invece di averne uno suo
  trigger?: React.ReactNode
}

function toDateInputValue(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

const LATE_DAY = LATE_ENROLLMENT_AFTER_DAY

const FIRST_MONTH_OPTIONS: { value: FirstMonthChoiceKind; label: string }[] = [
  { value: "FULL", label: "Dovuto intero" },
  { value: "REDUCED", label: "Dovuto ridotto" },
  { value: "WAIVED", label: "Non dovuto" },
]

function monthName(date: Date): string {
  return formatMeseIt(date).toLowerCase()
}

// "2026-11" → 1 novembre 2026 (mezzanotte UTC)
function monthDate(month: string): Date {
  return new Date(`${month}-01T00:00:00Z`)
}

export function EnrollCourseDialog({
  athleteId,
  activeCourses,
  currentAcademicYear,
  hasAssociationFee,
  enrolledCourseIds,
  paidMonths,
  trigger,
}: EnrollCourseDialogProps) {
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useActionPending()

  const form = useForm<EnrollmentCreateValues>({
    resolver: zodResolver(enrollmentCreateSchema),
    shouldFocusError: false,
    defaultValues: {
      courseId: "",
      enrollmentDate: new Date(),
      notes: "",
      feesFrom: undefined,
      firstMonth: "FULL",
      firstMonthAmountCents: undefined,
    },
  })
  const { formRef, onInvalid } = useFormErrorGuide(form.control)
  const watchedCourseId = useWatch({ control: form.control, name: "courseId" })
  const watchedDate = useWatch({ control: form.control, name: "enrollmentDate" })
  const watchedFeesFrom = useWatch({ control: form.control, name: "feesFrom" })
  const watchedFirstMonth = useWatch({ control: form.control, name: "firstMonth" })
  const watchedFirstAmount = useWatch({
    control: form.control,
    name: "firstMonthAmountCents",
  })
  const watchedWaivePaid = useWatch({
    control: form.control,
    name: "waivePaidMonths",
  })

  function onSubmit(formValues: EnrollmentCreateValues) {
    const values = { ...formValues, waivePaidMonths }
    // La scelta del primo mese parte solo se il dialog l'ha mostrata
    const payload: EnrollmentCreateValues = showFirstMonthChoice
      ? {
          ...values,
          firstMonthAmountCents:
            values.firstMonth === "REDUCED" ? values.firstMonthAmountCents : undefined,
        }
      : { ...values, firstMonth: undefined, firstMonthAmountCents: undefined }
    startTransition(async () => {
      const result = await callAction(() => createEnrollment(athleteId, payload))
      if (result.ok) {
        toast.success("Iscrizione creata")
        form.reset()
        setOpen(false)
      } else {
        toast.error(result.error)
      }
    })
  }

  const availableCourses = activeCourses.filter(
    (c) => !enrolledCourseIds.includes(c.id),
  )
  const noAcademicYear = !currentAcademicYear
  const noCoursesAvailable = availableCourses.length === 0

  // Anteprima di cosa genera l'iscrizione, con le stesse regole del server
  const selectedCourse =
    availableCourses.find((c) => c.id === watchedCourseId) ?? null
  const validDate =
    watchedDate instanceof Date && !Number.isNaN(watchedDate.getTime())
      ? toDateOnly(watchedDate)
      : null
  // «Contributo da»: finché non si sceglie un mese segue la data di iscrizione
  const yearRules = currentAcademicYear
    ? {
        academicYearStart: currentAcademicYear.startDate,
        academicYearLabel: currentAcademicYear.label,
        renewalDay: currentAcademicYear.monthlyRenewalDay,
      }
    : null
  const feesFromOptions = yearRules ? academicYearDueDates(yearRules) : []
  const defaultFirstDueDate =
    yearRules && validDate
      ? (monthlyDueDates({ ...yearRules, enrollmentDate: validDate })[0] ?? null)
      : null
  const feesFromValue =
    watchedFeesFrom ?? (defaultFirstDueDate ? monthKey(defaultFirstDueDate) : "")
  const showFeesFrom =
    feesFromOptions.length > 0 && selectedCourse?.monthlyFeeCents !== 0
  const preview =
    selectedCourse && validDate && currentAcademicYear
      ? enrollmentPreview({
          enrollmentDate: validDate,
          feesFrom: watchedFeesFrom,
          monthlyFeeCents: selectedCourse.monthlyFeeCents,
          academicYear: currentAcademicYear,
          hasAssociationFee,
        })
      : null
  // Mesi già pagati su un altro corso (src/lib/fees/already-paid-months.ts):
  // al cambio di corso la rata nuova è proposta come non dovuta
  const alreadyPaid = preview?.monthly
    ? alreadyPaidMonths({ paid: paidMonths, ...preview.monthly })
    : []
  const waivePaidMonths =
    alreadyPaid.length > 0 && (watchedWaivePaid ?? alreadyPaid[0].withdrawn)
  const firstMonthAlreadyPaid =
    waivePaidMonths &&
    preview?.monthly != null &&
    alreadyPaid[0].month === monthOfDueDate(preview.monthly.firstDueDate)
  // Iscrizione dopo il 15: cosa fare della rata di quel mese
  // (src/lib/fees/first-month.ts)
  const showFirstMonthChoice = Boolean(
    preview?.monthly &&
      validDate &&
      !firstMonthAlreadyPaid &&
      needsFirstMonthChoice(validDate, preview.monthly.firstDueDate),
  )
  const firstMonthKind: FirstMonthChoiceKind = showFirstMonthChoice
    ? (watchedFirstMonth ?? "FULL")
    : "FULL"

  // Un campo che sparisce si azzera: con un'altra data o un altro corso la
  // scelta sul primo mese può non servire più, e un «ridotto» senza importo
  // rimasto nascosto bloccava «Iscrivi» senza dire perché
  useEffect(() => {
    if (showFirstMonthChoice) return
    form.setValue("firstMonth", "FULL")
    form.setValue("firstMonthAmountCents", undefined)
    form.clearErrors(["firstMonth", "firstMonthAmountCents"])
  }, [showFirstMonthChoice, form])
  useEffect(() => {
    if (!showFeesFrom) form.setValue("feesFrom", undefined)
  }, [showFeesFrom, form])

  const today = todayDateOnly()
  const yearSlash = currentAcademicYear?.label.replace("-", "/") ?? ""
  const associationNotSet = preview?.association.kind === "not-set"

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm" disabled={noAcademicYear}>
            <Plus className="h-4 w-4" />
            Iscrivi a corso
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Iscrivi a corso</DialogTitle>
          <DialogDescription>
            Collega l&apos;allieva a un corso attivo per l&apos;anno accademico
            corrente.
          </DialogDescription>
        </DialogHeader>

        {currentAcademicYear && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>Anno accademico:</span>
            <Badge variant="secondary">{currentAcademicYear.label}</Badge>
          </div>
        )}

        {noCoursesAvailable ? (
          <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
            Nessun corso attivo disponibile per l&apos;iscrizione.
          </div>
        ) : (
          <Form {...form}>
            <form
              ref={formRef}
              onSubmit={form.handleSubmit(onSubmit, onInvalid)}
              className="space-y-4"
              noValidate
            >
              <FormField
                control={form.control}
                name="courseId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Corso</FormLabel>
                    <Select
                      value={field.value}
                      onValueChange={field.onChange}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Seleziona corso" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {availableCourses.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.name} · {formatEuro(c.monthlyFeeCents)}/mese
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="enrollmentDate"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Data iscrizione</FormLabel>
                    <FormControl>
                      <Input
                        type="date"
                        max={toDateInputValue(new Date())}
                        value={
                          field.value ? toDateInputValue(field.value) : ""
                        }
                        onChange={(e) =>
                          field.onChange(
                            e.target.value
                              ? new Date(e.target.value)
                              : undefined,
                          )
                        }
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {showFeesFrom ? (
                <FormField
                  control={form.control}
                  name="feesFrom"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Contributo da</FormLabel>
                      <Select
                        value={feesFromValue}
                        onValueChange={(value) => {
                          field.onChange(value)
                          // La scelta sul mese di iscrizione può sparire dal
                          // form: non deve restare un «ridotto» senza importo
                          form.setValue("firstMonth", "FULL")
                          form.setValue("firstMonthAmountCents", undefined)
                        }}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Seleziona mese" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {feesFromOptions.map((dueDate) => (
                            <SelectItem key={monthKey(dueDate)} value={monthKey(dueDate)}>
                              {formatMeseIt(dueDate)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormDescription>
                        Primo mese da pagare. Cambialo se non è quello di
                        iscrizione.
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              ) : null}

              <FormField
                control={form.control}
                name="notes"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Note (opzionale)</FormLabel>
                    <FormControl>
                      <Textarea
                        placeholder="Es. entra a febbraio, ripete propedeutica…"
                        rows={2}
                        {...field}
                        value={field.value ?? ""}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {alreadyPaid.length > 0 ? (
                <div
                  role="status"
                  className="space-y-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm"
                >
                  <ul className="space-y-1">
                    {alreadyPaid.map((p) => (
                      <li key={p.month}>
                        {formatMeseIt(monthDate(p.month))} è già pagato su «
                        {p.courseName}» (
                        <span className="font-mono tabular-nums">
                          {formatEuro(p.amountCents)}
                        </span>
                        ).
                      </li>
                    ))}
                  </ul>
                  {alreadyPaid[0].withdrawn ? null : (
                    <p className="text-xs text-muted-foreground">
                      Spunta la casella solo se cambia corso. Se li frequenta
                      tutti e due, il contributo è dovuto anche qui.
                    </p>
                  )}
                  <label className="flex min-h-11 cursor-pointer items-center gap-3">
                    <input
                      type="checkbox"
                      checked={waivePaidMonths}
                      onChange={(e) => {
                        form.setValue("waivePaidMonths", e.target.checked)
                        // La scelta sul primo mese può sparire dal form: non
                        // deve restare un «ridotto» senza importo
                        form.setValue("firstMonth", "FULL")
                        form.setValue("firstMonthAmountCents", undefined)
                      }}
                      className="size-4 accent-primary"
                    />
                    <span>
                      {alreadyPaid.length === 1
                        ? "Non chiedere di nuovo questo mese"
                        : "Non chiedere di nuovo questi mesi"}
                    </span>
                  </label>
                </div>
              ) : null}

              {showFirstMonthChoice && selectedCourse && validDate ? (
                <FormField
                  control={form.control}
                  name="firstMonth"
                  render={({ field }) => (
                    <FormItem>
                      <fieldset className="space-y-2">
                        <legend className="text-sm font-medium">
                          Rata di {monthName(validDate)}
                        </legend>
                        <p className="text-xs text-muted-foreground">
                          Iscrizione dopo il {LATE_DAY}: scegli cosa chiedere per
                          questo mese. Le rate dei mesi dopo restano intere.
                        </p>
                        {FIRST_MONTH_OPTIONS.map((option) => (
                          <label
                            key={option.value}
                            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-muted/50"
                          >
                            <input
                              type="radio"
                              name={field.name}
                              value={option.value}
                              checked={(field.value ?? "FULL") === option.value}
                              onChange={() => {
                                field.onChange(option.value)
                                if (option.value !== "REDUCED") {
                                  form.setValue("firstMonthAmountCents", undefined)
                                  form.clearErrors("firstMonthAmountCents")
                                }
                              }}
                              className="size-4 accent-primary"
                            />
                            <span>
                              {option.label}
                              {option.value === "FULL" ? (
                                <span className="font-mono text-muted-foreground">
                                  {" "}
                                  ({formatEuro(selectedCourse.monthlyFeeCents)})
                                </span>
                              ) : null}
                            </span>
                          </label>
                        ))}
                      </fieldset>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              ) : null}

              {showFirstMonthChoice && firstMonthKind === "REDUCED" ? (
                <FormField
                  control={form.control}
                  name="firstMonthAmountCents"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Importo ridotto (€)</FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          step="0.01"
                          min="0.01"
                          inputMode="decimal"
                          value={field.value ? field.value / 100 : ""}
                          onChange={(e) =>
                            field.onChange(
                              e.target.value === ""
                                ? undefined
                                : Math.round(Number(e.target.value) * 100),
                            )
                          }
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              ) : null}

              {preview && selectedCourse ? (
                <div
                  className="space-y-2 rounded-md border bg-muted/40 p-3 text-sm"
                  aria-live="polite"
                >
                  <p className="font-medium">Con questa iscrizione</p>

                  {preview.zeroFeeCourse ? (
                    <p className="flex gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-destructive">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>
                        «{selectedCourse.name}» ha contributo mensile 0 €:
                        l&apos;iscrizione non genera nessuna rata. Se è un
                        errore, imposta prima il contributo del corso.
                      </span>
                    </p>
                  ) : preview.monthly ? (
                    <p>
                      <span className="font-mono tabular-nums">
                        {preview.monthly.count}
                      </span>{" "}
                      {preview.monthly.count === 1
                        ? "rata mensile"
                        : "rate mensili"}{" "}
                      da{" "}
                      <span className="font-mono tabular-nums">
                        {formatEuro(preview.monthly.amountCents)}
                      </span>
                      {preview.monthly.count === 1
                        ? `, ${monthName(preview.monthly.firstDueDate)}`
                        : `, da ${monthName(preview.monthly.firstDueDate)} a ${monthName(preview.monthly.lastDueDate)}`}
                      <span className="block text-xs text-muted-foreground">
                        Prima scadenza{" "}
                        {formatDateShort(preview.monthly.firstDueDate)}
                        {preview.monthly.firstDueDate.getTime() < today.getTime() &&
                        firstMonthKind !== "WAIVED" &&
                        !firstMonthAlreadyPaid
                          ? " — già in ritardo"
                          : ""}
                        {firstMonthKind === "FULL" && !firstMonthAlreadyPaid
                          ? ". L'importo ridotto si registra all'incasso."
                          : null}
                      </span>
                      {waivePaidMonths
                        ? alreadyPaid.map((p) => (
                            <span key={p.month} className="block text-xs">
                              Rata di {monthName(monthDate(p.month))}: non dovuta
                              («{alreadyPaidWaiverReason(p)}»).
                            </span>
                          ))
                        : null}
                      {firstMonthKind === "WAIVED" && validDate ? (
                        <span className="block text-xs">
                          Rata di {monthName(preview.monthly.firstDueDate)}: non
                          dovuta («{firstMonthWaiverReason(validDate)}»).
                        </span>
                      ) : null}
                      {firstMonthKind === "REDUCED" ? (
                        <span className="block text-xs">
                          Rata di {monthName(preview.monthly.firstDueDate)}:{" "}
                          <span className="font-mono tabular-nums">
                            {watchedFirstAmount
                              ? formatEuro(watchedFirstAmount)
                              : "importo da indicare"}
                          </span>
                          .
                        </span>
                      ) : null}
                    </p>
                  ) : (
                    <p className="flex gap-2 text-amber-700 dark:text-amber-400">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>
                        Nessuna rata mensile: la data è dopo la fine dei corsi
                        (giugno).
                      </span>
                    </p>
                  )}

                  {preview.association.kind === "new" ? (
                    <p>
                      Contributo di iscrizione {yearSlash}:{" "}
                      <span className="font-mono tabular-nums">
                        {formatEuro(preview.association.amountCents)}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {" "}
                        · scadenza {formatDateShort(preview.association.dueDate)}
                      </span>
                    </p>
                  ) : preview.association.kind === "existing" ? (
                    <p className="text-muted-foreground">
                      Contributo di iscrizione {yearSlash}: già presente.
                    </p>
                  ) : (
                    <p className="flex gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-destructive">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>
                        Contributo di iscrizione {yearSlash} non impostato:
                        l&apos;iscrizione verrebbe rifiutata. Impostalo in Anni
                        accademici.
                      </span>
                    </p>
                  )}
                </div>
              ) : null}

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setOpen(false)}
                  disabled={isPending}
                >
                  Annulla
                </Button>
                <Button type="submit" disabled={isPending || associationNotSet}>
                  {isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Iscrizione...
                    </>
                  ) : preview?.zeroFeeCourse ? (
                    "Iscrivi senza rate"
                  ) : (
                    "Iscrivi"
                  )}
                </Button>
              </div>
            </form>
          </Form>
        )}
      </DialogContent>
    </Dialog>
  )
}
