"use client"

import type { ReactNode } from "react"
import {
  AlertTriangle,
  CheckCircle2,
  FileWarning,
  FileX,
  Undo2,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { CardImportRow } from "@/lib/affiliations/import-plan"
import { namesMatch, type MatchCandidate } from "@/lib/affiliations/name-match"
import { statusTone, TONE_BADGE } from "@/lib/status/tone"
import { cn } from "@/lib/utils"
import { formatDateShort } from "@/lib/utils/format"
import { listName } from "@/lib/utils/person-name"

export type SaveOutcome =
  | { ok: true; athleteId: string }
  | { ok: false; message: string }

const CHECK_BADGE = TONE_BADGE[statusTone({ kind: "cardImport", toCheck: true })]
const DONE_BADGE =
  "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100"

type Props = {
  row: CardImportRow
  athletes: MatchCandidate[]
  // Allieva scelta a mano, se c'è
  chosenId: string | undefined
  saved: SaveOutcome | undefined
  disabled: boolean
  onChoose: (athleteId: string) => void
  onConfirm: (athleteId: string) => void
  onSkip: (skip: boolean) => void
}

// Un PDF nel controllo prima di salvare: esito e motivo, chi c'è scritto sul
// PDF, a chi va la tessera. Il nome sul PDF si vede sempre, anche dopo una
// scelta a mano: è l'unico modo di accorgersi di averla sbagliata.
export function CardImportRowItem({
  row,
  athletes,
  chosenId,
  saved,
  disabled,
  onChoose,
  onConfirm,
  onSkip,
}: Props) {
  const { card, outcome } = row
  const done = saved?.ok === true
  const skipped = outcome.kind === "skipped"
  const athleteId = done
    ? saved.athleteId
    : "athleteId" in outcome
      ? outcome.athleteId
      : undefined
  const athlete = athletes.find((a) => a.id === athleteId)

  // Un numero già in archivio resta un doppione chiunque si scelga: lì la
  // tendina non cambierebbe niente
  const canChoose =
    !done &&
    !skipped &&
    card !== null &&
    (outcome.kind !== "duplicate_number" || chosenId !== undefined)

  return (
    <li
      className={cn(
        "grid gap-3 p-3 xl:@4xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.1fr)] xl:@4xl:gap-4",
        skipped && "opacity-60",
      )}
    >
      <div className="min-w-0 space-y-1 xl:@4xl:order-3">
        <Outcome row={row} athlete={athlete} chosen={!!chosenId} saved={saved} />
        {!done && outcome.kind === "different_person" && athlete ? (
          <Button
            type="button"
            variant="outline"
            className="mt-1 h-auto min-h-11 w-full whitespace-normal sm:w-auto"
            disabled={disabled}
            onClick={() => onConfirm(athlete.id)}
          >
            Confermo: è di {listName(athlete)}
          </Button>
        ) : null}
      </div>

      <div className="min-w-0 space-y-0.5 text-sm xl:@4xl:order-1">
        {card ? (
          <>
            <p className="[overflow-wrap:anywhere]">
              <span className="text-muted-foreground">Sul PDF: </span>
              {card.person ? (
                <>
                  <span className="font-medium">{card.person.name}</span>
                  <span className="text-muted-foreground">
                    {" "}
                    · nata il {formatDateShort(new Date(card.person.dateOfBirth))}
                  </span>
                </>
              ) : (
                <span className="text-muted-foreground">
                  il nome non si legge
                </span>
              )}
            </p>
            <p className="text-xs text-muted-foreground">
              Tessera n. <span className="font-mono">{card.cardNumber}</span>
              {card.cardType ? ` · ${card.cardType}` : ""} · anno {card.cardYear}{" "}
              · scade il {formatDateShort(new Date(card.expiryDate))}
            </p>
          </>
        ) : null}
        <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {row.fileName}
        </p>
      </div>

      <div className="min-w-0 space-y-1 xl:@4xl:order-2">
        {canChoose ? (
          <select
            className="min-h-11 w-full rounded-md border bg-background px-3 text-base md:text-sm"
            value={chosenId ?? athleteId ?? ""}
            disabled={disabled}
            onChange={(e) => onChoose(e.target.value)}
            aria-label={`Allieva per ${row.fileName}`}
          >
            {/* Abbinata dal nome: niente da annullare, si può solo cambiare */}
            {chosenId ? (
              <option value="">— annulla la scelta —</option>
            ) : athleteId ? null : (
              <option value="">— scegli l&apos;allieva —</option>
            )}
            {outcome.kind === "ambiguous" ? (
              <optgroup label="Corrispondono al PDF">
                {athletes
                  .filter((a) => outcome.athleteIds.includes(a.id))
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {listName(a)}
                    </option>
                  ))}
              </optgroup>
            ) : null}
            <AthleteOptions
              athletes={
                outcome.kind === "ambiguous"
                  ? athletes.filter((a) => !outcome.athleteIds.includes(a.id))
                  : athletes
              }
              grouped={outcome.kind === "ambiguous"}
            />
          </select>
        ) : athlete ? (
          <p className="text-sm font-medium">{listName(athlete)}</p>
        ) : null}
        {done ? null : (
          <Button
            type="button"
            variant="ghost"
            className="min-h-11 px-2 text-muted-foreground"
            disabled={disabled}
            onClick={() => onSkip(!skipped)}
          >
            {skipped ? <Undo2 className="h-4 w-4" /> : <FileX className="h-4 w-4" />}
            {skipped ? "Rimettilo fra quelli da caricare" : "Non caricare questo file"}
          </Button>
        )}
      </div>
    </li>
  )
}

function AthleteOptions({
  athletes,
  grouped,
}: {
  athletes: MatchCandidate[]
  grouped: boolean
}) {
  const options = athletes.map((a) => (
    <option key={a.id} value={a.id}>
      {listName(a)}
    </option>
  ))
  return grouped ? <optgroup label="Tutte le altre">{options}</optgroup> : options
}

function Line({
  icon: Icon,
  label,
  className,
  children,
}: {
  icon: typeof AlertTriangle
  label: string
  className?: string
  children?: ReactNode
}) {
  return (
    <>
      <Badge variant="outline" className={cn("gap-1", className)}>
        <Icon className="h-3 w-3" />
        {label}
      </Badge>
      {children ? <p className="text-sm">{children}</p> : null}
    </>
  )
}

function Outcome({
  row,
  athlete,
  chosen,
  saved,
}: {
  row: CardImportRow
  athlete: MatchCandidate | undefined
  chosen: boolean
  saved: SaveOutcome | undefined
}) {
  const { card, outcome } = row
  const name = athlete ? listName(athlete) : "L'allieva"

  if (saved?.ok) {
    return <Line icon={CheckCircle2} label="Salvata" className={DONE_BADGE} />
  }
  if (saved) {
    return (
      <Line icon={FileWarning} label="Non salvata" className={TONE_BADGE.block}>
        {saved.message}
      </Line>
    )
  }

  // Il nome può essere giusto e la data di nascita no: è un'altra cosa da
  // controllare (un errore in anagrafica, o due omonime)
  const sameName =
    !!athlete && !!card?.person && namesMatch(card.person.tokens, athlete)
  const difference = sameName ? "Data di nascita diversa" : "Nome diverso"

  switch (outcome.kind) {
    case "ready":
      if (outcome.confirmed) {
        return (
          <Line
            icon={AlertTriangle}
            label={`${difference} · confermata`}
            className={CHECK_BADGE}
          >
            La tessera va a {name}.
          </Line>
        )
      }
      return (
        <Line icon={CheckCircle2} label="Abbinata" className={DONE_BADGE}>
          {chosen && !card?.person
            ? "Scelta da te: sul PDF il nome non si legge."
            : null}
        </Line>
      )
    case "different_person":
      return (
        <Line icon={AlertTriangle} label={difference} className={CHECK_BADGE}>
          {sameName && athlete && card?.person
            ? `Sul PDF è nata il ${formatDateShort(new Date(card.person.dateOfBirth))}, in anagrafica il ${formatDateShort(new Date(athlete.dateOfBirth))}.`
            : `Sul PDF c'è ${card?.person?.name}, hai scelto ${name}.`}{" "}
          Se è giusto conferma, altrimenti cambia allieva.
        </Line>
      )
    case "not_found":
      return (
        <Line icon={AlertTriangle} label="Non trovata" className={CHECK_BADGE}>
          {card?.person
            ? "Nessuna allieva con questo nome e questa data di nascita: scegli tu."
            : "Il nome sul PDF non si legge: scegli tu l'allieva."}
        </Line>
      )
    case "ambiguous":
      return (
        <Line icon={AlertTriangle} label="Più di una" className={CHECK_BADGE}>
          {outcome.athleteIds.length} allieve corrispondono: scegli tu.
        </Line>
      )
    case "already_present":
      return (
        <Line icon={AlertTriangle} label="Già presente">
          {name} ha già una tessera per quell&apos;anno. Questo file non verrà
          caricato.
        </Line>
      )
    case "athlete_taken":
      return (
        <Line icon={AlertTriangle} label="Doppione">
          Un altro di questi file è già per {name}. Questo non verrà caricato.
        </Line>
      )
    case "duplicate_number":
      return (
        <Line icon={AlertTriangle} label="Doppione">
          {outcome.inBatch
            ? "La stessa tessera è già in un altro di questi file."
            : "Questa tessera è già in archivio."}
        </Line>
      )
    case "discarded":
      return (
        <Line icon={FileWarning} label="Scartato" className={TONE_BADGE.block}>
          {outcome.reason === "OTHER_ENTITY"
            ? "Non è una tessera di questo ente."
            : `Illeggibile: manca ${outcome.missing.join(", ")}.`}
        </Line>
      )
    case "skipped":
      return <Line icon={FileX} label="Non verrà caricato" />
  }
}
