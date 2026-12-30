"use client"

import { useState } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import type { PaymentMethod } from "@prisma/client"
import { AlertTriangle, ChevronDown, Loader2 } from "lucide-react"

import {
  FREE_PAYMENT_LABEL,
  defaultPayerId,
  missingToCollect,
  notesArePrinted,
  overdueToCollect,
  schedulesInView,
} from "@/lib/payments/collection-form"
import {
  collectionCapCents,
  eurToCents,
  planCollection,
} from "@/lib/payments/collection-plan"
import {
  monthBadge,
  raisedRows,
  reducedRows,
  type ReducedRow,
} from "@/lib/payments/reduced-collection"
import { daysOverdue } from "@/lib/scadenze/due-label"
import {
  FEE_TYPE_LABELS,
  paymentFormSchema,
  type PaymentFormValues,
} from "@/lib/schemas/payment"
import { formatDateShort, formatEuro } from "@/lib/utils/format"
import { listName } from "@/lib/utils/person-name"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useActionPending } from "@/lib/actions/use-action-pending"
import { useIdempotencyKey } from "@/lib/forms/use-idempotency-key"

import {
  SaveFailureNotice,
  type SaveFailure,
} from "../../_components/save-failure-notice"
import type { AthleteWithFormRelations, OpenScheduleOption } from "../queries"
import { AthleteSearchField } from "./athlete-search-field"
import { CollectionFooter } from "./collection-dialog"
import { MethodPicker } from "./method-picker"
import { submitPayment } from "./submit-payment"

interface PaymentFormProps {
  athletes: AthleteWithFormRelations[]
  // Scadenze da incassare per allieva (id allieva → scadenze aperte)
  openSchedulesByAthlete: Record<string, OpenScheduleOption[]>
  initialAthleteId?: string
  // Scadenze da spuntare all'apertura. Assente = quelle in ritardo
  initialScheduleIds?: string[]
  // Riceve l'id del pagamento creato: serve per emettere subito la ricevuta
  onSuccess?: (paymentId: string) => void
}

// Tipi per il pagamento libero (nessuna scadenza spuntata)
const FEE_TYPE_ORDER = [
  "TRIAL_LESSON",
  "OTHER",
  "ASSOCIATION",
  "MONTHLY",
  "STAGE",
  "SHOWCASE_1",
  "SHOWCASE_2",
  "COSTUME",
] as const

function toDateInputValue(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

function parseEurInput(value: string): number {
  const parsed = parseFloat(value)
  return Number.isFinite(parsed) ? parsed : 0
}

// Quello che dipende dall'allieva scelta: chi paga e cosa è già spuntato
function choicesFor(
  athlete: AthleteWithFormRelations | undefined,
  options: OpenScheduleOption[],
  scheduleIds: string[] | undefined,
  at: Date,
) {
  const chosen = scheduleIds
    ? options.filter((o) => scheduleIds.includes(o.id))
    : overdueToCollect(options, at)
  return {
    athleteId: athlete?.id ?? "",
    parentId: athlete ? defaultPayerId(athlete.parentRelations) : "",
    freePayment: false,
    paymentScheduleIds: chosen.map((o) => o.id),
    scheduleAmountsEur: Object.fromEntries(
      chosen.map((o) => [o.id, o.amountCents / 100]),
    ),
    feeType: chosen[0]?.feeType ?? ("OTHER" as const),
    amountEur: chosen.reduce((sum, o) => sum + o.amountCents, 0) / 100,
    notes: "",
  }
}

export function PaymentForm({
  athletes,
  openSchedulesByAthlete,
  initialAthleteId,
  initialScheduleIds,
  onSuccess,
}: PaymentFormProps) {
  const [isPending, startTransition] = useActionPending()
  const [failure, setFailure] = useState<SaveFailure | null>(null)
  const [idempotencyKey, renewIdempotencyKey] = useIdempotencyKey()
  // Le scadenze come erano all'apertura. Dopo un timeout la pagina dietro può
  // aggiornarsi con il pagamento già registrato: le righe spuntate non devono
  // sparire mentre si riprova.
  const [schedules] = useState(openSchedulesByAthlete)
  const [now] = useState(() => new Date())
  const [showAll, setShowAll] = useState(false)

  const [initial] = useState(() =>
    choicesFor(
      athletes.find((a) => a.id === initialAthleteId),
      openSchedulesByAthlete[initialAthleteId ?? ""] ?? [],
      initialScheduleIds,
      now,
    ),
  )
  const form = useForm<PaymentFormValues>({
    resolver: zodResolver(paymentFormSchema),
    // Il metodo non ha un valore di partenza: si sceglie ogni volta
    defaultValues: { ...initial, method: undefined, paymentDate: now },
  })

  const values = form.watch()
  const method: PaymentMethod | undefined = values.method
  const selectedIds = values.paymentScheduleIds
  const rowAmounts = values.scheduleAmountsEur ?? {}
  const hasContributions = selectedIds.length > 0
  const isFree = !hasContributions && values.freePayment === true

  const selectedAthlete = athletes.find((a) => a.id === values.athleteId)
  const options = schedules[values.athleteId] ?? []
  const shown = showAll
    ? options
    : schedulesInView(
        options,
        [...initial.paymentScheduleIds, ...selectedIds],
        now,
      )
  const hiddenCount = options.length - shown.length

  const selectedOptions = options.filter((o) => selectedIds.includes(o.id))
  const selectedCategory = selectedOptions[0]?.category ?? null
  const hasSeparateNumbering =
    selectedCategory !== null &&
    options.some((o) => o.category !== selectedCategory)

  // Importo incassato di una riga: quello scritto, altrimenti la scadenza
  function rowCents(option: OpenScheduleOption): number {
    const eur = rowAmounts[option.id]
    return eur === undefined ? option.amountCents : eurToCents(eur)
  }

  // Stesse regole del server: niente righe a zero o oltre il dovuto
  const plan = hasContributions
    ? planCollection({
        schedules: selectedOptions,
        totalCents: selectedOptions.reduce((sum, o) => sum + rowCents(o), 0),
        rowCents: Object.fromEntries(
          selectedOptions.map((o) => [o.id, rowCents(o)]),
        ),
      })
    : null
  const planError = plan && !plan.ok ? plan.error : null

  // Le scadenze che cambierebbero importo, con nome e cifre: è la frase che
  // va letta prima di confermare
  const collectedRows = selectedOptions.map((o) => ({
    id: o.id,
    description: o.description,
    amountCents: o.amountCents,
    collectedCents: rowCents(o),
  }))
  const reduced = reducedRows(collectedRows)
  const raised = planError ? [] : raisedRows(collectedRows)

  const missing = missingToCollect({ ...values, method })

  function selectAthlete(athleteId: string) {
    const choices = choicesFor(
      athletes.find((a) => a.id === athleteId),
      schedules[athleteId] ?? [],
      undefined,
      now,
    )
    // Il metodo era scelto per l'altra famiglia
    form.reset({
      ...choices,
      method: undefined,
      paymentDate: form.getValues("paymentDate"),
    })
    setShowAll(false)
    setFailure(null)
  }

  function setContributions(ids: string[], amounts: Record<string, number>) {
    const chosen = options.filter((o) => ids.includes(o.id))
    const totalCents = chosen.reduce(
      (sum, o) => sum + eurToCents(amounts[o.id] ?? o.amountCents / 100),
      0,
    )
    form.setValue("paymentScheduleIds", ids)
    form.setValue("scheduleAmountsEur", amounts)
    form.setValue("amountEur", totalCents / 100)
    form.setValue("feeType", chosen[0]?.feeType ?? "OTHER")
  }

  // La riga entra con l'importo della scadenza. Un importo già cambiato su
  // un'altra riga resta.
  function toggleSchedule(option: OpenScheduleOption, checked: boolean) {
    const next = checked
      ? [...selectedIds, option.id]
      : selectedIds.filter((id) => id !== option.id)
    const amounts = { ...rowAmounts }
    if (checked) amounts[option.id] = option.amountCents / 100
    else delete amounts[option.id]

    // Nota interna e descrizione stampata sono lo stesso dato: passando da
    // una all'altra si riparte da vuoto, o la nota finirebbe in ricevuta
    if (values.freePayment || next.length === 0) form.setValue("notes", "")
    form.setValue("freePayment", false)
    setContributions(next, amounts)
  }

  function toggleFree(checked: boolean) {
    form.setValue("notes", "")
    form.setValue("freePayment", checked)
    setContributions([], {})
  }

  function onSubmit(submitted: PaymentFormValues) {
    const payload = { ...submitted, idempotencyKey }
    setFailure(null)
    startTransition(() =>
      submitPayment(payload, {
        saved: (paymentId) => {
          renewIdempotencyKey()
          form.reset()
          onSuccess?.(paymentId)
        },
        failed: setFailure,
      }),
    )
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
        <div className="space-y-2">
          <p className="text-sm font-medium">Allieva</p>
          <AthleteSearchField
            athletes={athletes}
            value={values.athleteId}
            onChange={selectAthlete}
            disabled={isPending}
          />
        </div>

        {selectedAthlete ? (
          <>
            <div className="space-y-2">
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-sm font-medium">Contributi da incassare</p>
                {hasContributions ? (
                  <p className="text-xs text-muted-foreground">
                    Importo incassato
                  </p>
                ) : null}
              </div>
              {options.length === 0 ? (
                <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
                  Nessun contributo aperto per questa allieva.
                </p>
              ) : (
                <ul className="space-y-2">
                  {shown.map((option) => (
                    <ScheduleRow
                      key={option.id}
                      option={option}
                      checked={selectedIds.includes(option.id)}
                      blocked={
                        selectedCategory !== null &&
                        option.category !== selectedCategory
                      }
                      overdue={daysOverdue(option.dueDate, now) > 0}
                      amountEur={rowAmounts[option.id]}
                      disabled={isPending}
                      onToggle={(checked) => toggleSchedule(option, checked)}
                      onAmount={(eur) =>
                        setContributions(selectedIds, {
                          ...rowAmounts,
                          [option.id]: eur,
                        })
                      }
                    />
                  ))}
                </ul>
              )}
              {hiddenCount > 0 ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="h-11 w-full"
                  onClick={() => setShowAll(true)}
                >
                  <ChevronDown className="h-4 w-4" />
                  Mostra gli altri mesi ({hiddenCount})
                </Button>
              ) : null}
              {hasSeparateNumbering ? (
                <p className="text-xs text-muted-foreground">
                  I contributi saggio e costumi hanno una numerazione ricevute
                  separata: vanno registrati in un pagamento a parte.
                </p>
              ) : null}
              <label
                className={cn(
                  "flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-dashed px-3 py-2 text-sm",
                  isFree && "border-solid border-primary/50 bg-primary/5",
                )}
              >
                <Checkbox
                  checked={isFree}
                  disabled={isPending}
                  onCheckedChange={(checked) => toggleFree(checked === true)}
                  aria-label={FREE_PAYMENT_LABEL}
                />
                {FREE_PAYMENT_LABEL}
              </label>
              {planError ? (
                <p className="text-sm text-destructive">{planError}</p>
              ) : null}
            </div>

            {isFree ? (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField
                    control={form.control}
                    name="feeType"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Causale</FormLabel>
                        <Select
                          value={field.value}
                          onValueChange={(feeType) => {
                            field.onChange(feeType)
                            // Lì la descrizione non c'è
                            if (feeType === "ASSOCIATION") {
                              form.setValue("notes", "")
                            }
                          }}
                        >
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {FEE_TYPE_ORDER.map((type) => (
                              <SelectItem key={type} value={type}>
                                {FEE_TYPE_LABELS[type]}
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
                    name="amountEur"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Importo (€)</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            inputMode="decimal"
                            step="0.01"
                            min="0.01"
                            placeholder="0.00"
                            className="h-11 font-mono tabular-nums"
                            value={field.value === 0 ? "" : field.value}
                            onChange={(e) =>
                              field.onChange(parseEurInput(e.target.value))
                            }
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
                {notesArePrinted({
                  feeType: values.feeType,
                  scheduleCount: 0,
                }) ? (
                  <FormField
                    control={form.control}
                    name="notes"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          Descrizione (stampata sulla ricevuta)
                        </FormLabel>
                        <FormControl>
                          <Input
                            className="h-11"
                            maxLength={500}
                            placeholder="Es. noleggio body"
                            {...field}
                            value={field.value ?? ""}
                          />
                        </FormControl>
                        {values.feeType !== "OTHER" ? (
                          <FormDescription>
                            Facoltativa: senza, la ricevuta riporta la causale.
                          </FormDescription>
                        ) : null}
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                ) : (
                  <p className="rounded-md border bg-muted/50 p-3 text-sm">
                    {options.some((o) => o.feeType === "ASSOCIATION")
                      ? "Il contributo di iscrizione dell'anno è nell'elenco sopra: spuntalo per chiuderlo."
                      : "Nessun contributo di iscrizione aperto per quest'anno. Se l'allieva non è ancora iscritta a un corso, il pagamento verrà abbinato al contributo quando la iscrivi."}
                  </p>
                )}
              </>
            ) : null}

            <MethodPicker
              value={method}
              onChange={(next) => form.setValue("method", next)}
              lastMethod={selectedAthlete.lastMethod}
              disabled={isPending}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="paymentDate"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Data pagamento</FormLabel>
                    <FormControl>
                      <Input
                        type="date"
                        className="h-11"
                        max={toDateInputValue(new Date())}
                        value={field.value ? toDateInputValue(field.value) : ""}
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
              {selectedAthlete.parentRelations.length > 1 ? (
                <FormField
                  control={form.control}
                  name="parentId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Pagante</FormLabel>
                      <Select
                        value={field.value ?? ""}
                        onValueChange={field.onChange}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Scegli chi paga" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {selectedAthlete.parentRelations.map((r) => (
                            <SelectItem key={r.parent.id} value={r.parent.id}>
                              {listName(r.parent)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              ) : null}
            </div>

            {hasContributions ? (
              <FormField
                control={form.control}
                name="notes"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Note interne (facoltative)</FormLabel>
                    <FormControl>
                      <Textarea
                        rows={2}
                        maxLength={500}
                        placeholder={
                          reduced.length > 0
                            ? "Motivo, es. iscritta dal 15/09"
                            : undefined
                        }
                        {...field}
                        value={field.value ?? ""}
                      />
                    </FormControl>
                    <FormDescription>
                      Non compaiono sulla ricevuta.
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            ) : null}
          </>
        ) : null}

        <AmountChangeNotice
          rows={raised}
          title={
            raised.length === 1
              ? "Questa scadenza era rimasta sotto la quota del corso:"
              : "Queste scadenze erano rimaste sotto la quota del corso:"
          }
          outcome="e risulta pagata."
          hint="La correzione dell'importo resta nel registro delle modifiche, insieme al pagamento."
        />
        <AmountChangeNotice
          rows={reduced}
          title={
            reduced.length === 1
              ? "Stai incassando meno del dovuto su questa scadenza:"
              : "Stai incassando meno del dovuto su queste scadenze:"
          }
          outcome="e risulta pagata, senza residuo."
          hint="Controlla che sia il mese giusto. Per rimetterla a posto dopo serve «Modifica importo» sulla scadenza."
        />

        <SaveFailureNotice failure={failure} />

        <CollectionFooter>
          {missing.length > 0 ? (
            <p id="collection-missing" className="text-xs text-status-fix">
              Manca: {missing.join("; ")}.
            </p>
          ) : null}
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">
                {selectedIds.length === 0
                  ? "Totale"
                  : selectedIds.length === 1
                    ? "Totale · 1 contributo"
                    : `Totale · ${selectedIds.length} contributi`}
              </p>
              <p className="font-mono text-lg font-semibold tabular-nums">
                {formatEuro(eurToCents(values.amountEur))}
              </p>
            </div>
            <Button
              type="submit"
              className="h-11"
              disabled={isPending || missing.length > 0 || planError !== null}
              aria-describedby={
                missing.length > 0 ? "collection-missing" : undefined
              }
            >
              {isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Registrazione…
                </>
              ) : (
                "Registra pagamento"
              )}
            </Button>
          </div>
        </CollectionFooter>
      </form>
    </Form>
  )
}

function ScheduleRow({
  option,
  checked,
  blocked,
  overdue,
  amountEur,
  disabled,
  onToggle,
  onAmount,
}: {
  option: OpenScheduleOption
  checked: boolean
  // Numerazione ricevute diversa da quella delle righe già spuntate
  blocked: boolean
  overdue: boolean
  amountEur: number | undefined
  disabled: boolean
  onToggle: (checked: boolean) => void
  onAmount: (eur: number) => void
}) {
  const eur = amountEur ?? option.amountCents / 100
  const belowCourseFee =
    option.referenceAmountCents !== null &&
    option.amountCents < option.referenceAmountCents

  return (
    <li
      className={cn(
        "flex min-h-11 items-center gap-3 rounded-md border px-3 py-2",
        checked && "border-primary/50 bg-primary/5",
      )}
    >
      <label
        className={cn(
          "flex min-w-0 flex-1 items-center gap-3",
          blocked ? "cursor-not-allowed opacity-50" : "cursor-pointer",
        )}
      >
        <Checkbox
          checked={checked}
          disabled={blocked || disabled}
          onCheckedChange={(value) => onToggle(value === true)}
          aria-label={option.description}
        />
        {option.feeType === "MONTHLY" ? (
          <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums">
            {monthBadge(new Date(option.dueDate))}
          </span>
        ) : null}
        <span className="min-w-0 flex-1">
          <span className="block text-sm">{option.description}</span>
          <span className="block text-xs text-muted-foreground">
            Scadenza {formatDateShort(new Date(option.dueDate))}
            {overdue ? (
              <span className="text-status-fix"> · in ritardo</span>
            ) : null}
          </span>
        </span>
      </label>
      {checked ? (
        <span className="flex shrink-0 flex-col items-end gap-0.5">
          <Input
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0.01"
            max={collectionCapCents(option) / 100}
            aria-label={`Importo incassato per ${option.description}`}
            className="h-11 w-24 text-right font-mono tabular-nums"
            value={eur === 0 ? "" : eur}
            disabled={disabled}
            onChange={(e) => onAmount(parseEurInput(e.target.value))}
          />
          {eurToCents(eur) !== option.amountCents ? (
            <span className="text-xs text-muted-foreground">
              invece di{" "}
              <span className="font-mono tabular-nums">
                {formatEuro(option.amountCents)}
              </span>
            </span>
          ) : null}
          {belowCourseFee ? (
            <span className="max-w-[16rem] text-right text-xs text-status-fix">
              La quota del corso è{" "}
              <span className="font-mono tabular-nums">
                {formatEuro(option.referenceAmountCents ?? 0)}
              </span>
              : puoi incassarla per intero e la scadenza torna a quella cifra.
            </span>
          ) : null}
        </span>
      ) : (
        <span className="shrink-0 font-mono text-sm tabular-nums">
          {formatEuro(option.amountCents)}
        </span>
      )}
    </li>
  )
}

function AmountChangeNotice({
  rows,
  title,
  outcome,
  hint,
}: {
  rows: ReducedRow[]
  title: string
  outcome: string
  hint: string
}) {
  if (rows.length === 0) return null
  return (
    <div className="space-y-2 rounded-md border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
      <p className="flex items-start gap-2 font-medium">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        {title}
      </p>
      <ul className="space-y-1 pl-6">
        {rows.map((r) => (
          <li key={r.id}>
            <strong>{r.description}</strong>: passa da{" "}
            <span className="font-mono tabular-nums">
              {formatEuro(r.fromCents)}
            </span>{" "}
            a{" "}
            <span className="font-mono tabular-nums">
              {formatEuro(r.toCents)}
            </span>{" "}
            {outcome}
          </li>
        ))}
      </ul>
      <p className="pl-6 text-xs text-amber-800 dark:text-amber-200">{hint}</p>
    </div>
  )
}
