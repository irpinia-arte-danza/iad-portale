"use client"

import * as React from "react"
import { useRouter, unstable_rethrow } from "next/navigation"
import { Loader2, Upload, X } from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  CARD_FILE_ACCEPT,
  CARD_MAX_FILES_PER_BATCH,
  cardFileError,
} from "@/lib/affiliations/file-rules"
import {
  buildImportPlan,
  readyRows,
  reviewOrder,
  type ExistingCard,
} from "@/lib/affiliations/import-plan"
import type { MatchCandidate } from "@/lib/affiliations/name-match"
import type { CardEntity } from "@/lib/affiliations/parsers"
import { cn } from "@/lib/utils"

import { chunkFilesByBytes } from "@/lib/uploads/chunk-files"
import { UPLOAD_MAX_BYTES } from "@/lib/uploads/upload-limits"

import { importCardFile, previewCardImport, type ParsedFile } from "../actions"
import { logError } from "@/lib/logging/log-error"
import { callAction, isConnectionFailure } from "@/lib/actions/call-action"

import { CardImportRowItem, type SaveOutcome } from "./card-import-row"

// I file letti in una chiamata: i PDF viaggiano interi, e il corpo della
// server action ha un tetto (5 MB in next.config, 4,5 su Vercel). Gruppi da
// al massimo 8 file e 4 MB in tutto; un file da solo ci sta sempre. Le righe
// restano numerate come i file scelti.
const READ_CHUNK_FILES = 8

type Props = {
  entity: CardEntity
}

function without<T>(record: Record<number, T>, index: number) {
  const next = { ...record }
  delete next[index]
  return next
}

export function CardImport({ entity }: Props) {
  const router = useRouter()
  const inputRef = React.useRef<HTMLInputElement>(null)

  const [files, setFiles] = React.useState<File[]>([])
  const [dragging, setDragging] = React.useState(false)
  const [reading, setReading] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [progress, setProgress] = React.useState({ done: 0, total: 0 })
  // Quelli già letti, nell'ordine dei file: gli altri sono sempre in coda
  const [parsedFiles, setParsedFiles] = React.useState<ParsedFile[]>([])
  const [athletes, setAthletes] = React.useState<MatchCandidate[]>([])
  const [existingCards, setExistingCards] = React.useState<ExistingCard[]>([])
  const [overrides, setOverrides] = React.useState<Record<number, string>>({})
  const [confirmed, setConfirmed] = React.useState<Record<number, string>>({})
  const [skipped, setSkipped] = React.useState<ReadonlySet<number>>(new Set())
  const [saved, setSaved] = React.useState<Record<number, SaveOutcome>>({})

  const busy = reading || saving
  const unread = files.length - parsedFiles.length

  // Il piano si ricostruisce da zero a ogni abbinamento a mano: duplicati e
  // "già presente" restano coerenti senza tornare al server
  const rows = React.useMemo(() => {
    const plan = buildImportPlan({
      files: parsedFiles,
      athletes,
      existingCards,
      overrides,
      confirmed,
      skipped,
    })
    const byIndex = new Map(plan.map((r) => [r.index, r]))
    const untouched = buildImportPlan({
      files: parsedFiles,
      athletes,
      existingCards,
    })
    return reviewOrder(untouched).map((index) => byIndex.get(index)!)
  }, [parsedFiles, athletes, existingCards, overrides, confirmed, skipped])

  const toSave = readyRows(rows).filter((r) => !saved[r.index]?.ok)
  const open = rows.filter((r) => !saved[r.index]?.ok)
  const toChoose = open.filter(
    (r) => r.outcome.kind === "not_found" || r.outcome.kind === "ambiguous",
  ).length
  const toConfirm = open.filter(
    (r) => r.outcome.kind === "different_person",
  ).length

  function reset() {
    setFiles([])
    setParsedFiles([])
    setOverrides({})
    setConfirmed({})
    setSkipped(new Set())
    setSaved({})
    setProgress({ done: 0, total: 0 })
  }

  // Scelti i file, si leggono da soli: leggere non salva niente, la sicurezza
  // sta in «Conferma e salva». Aggiungendone altri si leggono solo i nuovi, e
  // le scelte già fatte restano.
  function addFiles(incoming: File[]) {
    if (busy) return
    const accepted: File[] = []
    const rejected: string[] = []
    for (const file of incoming) {
      const error = cardFileError(file)
      if (error) rejected.push(`${file.name}: ${error}`)
      else accepted.push(file)
    }
    if (rejected.length > 0) {
      toast.error(
        rejected.length === 1
          ? rejected[0]
          : `${rejected.length} file scartati (solo PDF, max 4 MB)`,
      )
    }
    if (accepted.length === 0) return

    const merged = [...files]
    for (const file of accepted) {
      const already = merged.some(
        (f) => f.name === file.name && f.size === file.size,
      )
      if (!already) merged.push(file)
    }
    if (merged.length === files.length) {
      toast.info(
        accepted.length === 1
          ? "Questo file è già nell'elenco"
          : "Questi file sono già nell'elenco",
      )
      return
    }
    if (merged.length > CARD_MAX_FILES_PER_BATCH) {
      toast.error(
        `Troppi file insieme: al massimo ${CARD_MAX_FILES_PER_BATCH} per volta`,
      )
      merged.length = CARD_MAX_FILES_PER_BATCH
    }
    setFiles(merged)
    void readFrom(merged, parsedFiles.length)
  }

  // Legge i file da `from` in poi. Se un gruppo non riesce, quelli già letti
  // restano e «Riprova» riparte da lì.
  async function readFrom(all: File[], from: number) {
    if (from >= all.length) return
    setReading(true)
    try {
      const chunks = chunkFilesByBytes(all.slice(from), {
        maxFiles: READ_CHUNK_FILES,
        maxBytes: UPLOAD_MAX_BYTES,
      })
      for (const { start, files: chunk } of chunks) {
        const formData = new FormData()
        formData.set("entity", entity)
        formData.set("offset", String(from + start))
        for (const file of chunk) formData.append("files", file)

        const result = await callAction(() => previewCardImport(formData))
        if (!result.ok) {
          // Leggere non salva niente: il messaggio generico direbbe di
          // controllare se è già stato salvato
          toast.error(
            isConnectionFailure(result)
              ? "Connessione assente o lenta: i PDF non sono stati letti."
              : result.error,
          )
          return
        }
        const read = result.data
        if (!read) return
        setAthletes(read.athletes)
        setExistingCards(read.existingCards)
        setParsedFiles((prev) => [...prev, ...read.files])
      }
    } catch (error) {
      unstable_rethrow(error)
      logError("[tessere] lettura fallita", error)
      toast.error("Errore durante la lettura dei PDF")
    } finally {
      setReading(false)
    }
  }

  function onChoose(index: number, athleteId: string) {
    setOverrides((prev) =>
      athleteId ? { ...prev, [index]: athleteId } : without(prev, index),
    )
    // Conferma e salvataggio non riuscito riguardavano la scelta di prima
    setConfirmed((prev) => without(prev, index))
    setSaved((prev) => without(prev, index))
  }

  function onSkip(index: number, skip: boolean) {
    setSkipped((prev) => {
      const next = new Set(prev)
      if (skip) next.add(index)
      else next.delete(index)
      return next
    })
  }

  async function onConfirm() {
    if (toSave.length === 0) return
    setSaving(true)
    setProgress({ done: 0, total: toSave.length })

    let okCount = 0
    // Una alla volta: l'unicità della tessera si controlla a ogni scrittura,
    // e in parallelo due file per la stessa allieva si incrocerebbero
    for (const row of toSave) {
      const file = files[row.index]
      if (!file || row.outcome.kind !== "ready") continue
      const formData = new FormData()
      formData.set("entity", entity)
      formData.set("file", file)
      formData.set("athleteId", row.outcome.athleteId)
      // Sul PDF c'è un altro nome, e chi carica l'ha confermato sulla riga
      if (row.outcome.confirmed) formData.set("confirmMismatch", "1")

      // Un fallimento (rete, timeout) diventa il motivo della riga: il ciclo
      // va avanti e «Salvataggio» non resta acceso
      const result = await callAction(() => importCardFile(formData))
      const outcome: SaveOutcome = result.ok
        ? { ok: true, athleteId: row.outcome.athleteId }
        : { ok: false, message: result.error }
      if (result.ok) okCount += 1
      setSaved((prev) => ({ ...prev, [row.index]: outcome }))
      setProgress((p) => ({ ...p, done: p.done + 1 }))
    }

    setSaving(false)
    if (okCount > 0) {
      toast.success(
        okCount === 1 ? "1 tessera salvata" : `${okCount} tessere salvate`,
      )
      router.refresh()
    }
    if (okCount < toSave.length) {
      toast.error(
        `${toSave.length - okCount} non salvate: guarda il motivo nella riga`,
      )
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Upload className="h-5 w-5 text-muted-foreground" />
          Carica le tessere {entity}
        </CardTitle>
        <CardDescription>
          Scegli tutti i PDF insieme: si leggono da soli e si abbinano alle
          allieve. Niente viene salvato finché non confermi.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <input
          ref={inputRef}
          type="file"
          accept={CARD_FILE_ACCEPT}
          multiple
          className="hidden"
          onChange={(e) => {
            const picked = Array.from(e.target.files ?? [])
            // Lo stesso file si deve poter riscegliere
            e.target.value = ""
            addFiles(picked)
          }}
        />

        {/* Il tasto è l'azione, ovunque: su iPad e telefono non si trascina
            niente, e un'area tratteggiata grande quanto la card con un
            tastino grigio dentro faceva sembrare il trascinamento l'unico
            modo. */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Button
            type="button"
            className="min-h-11"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            <Upload className="h-4 w-4" />
            Scegli i PDF delle tessere
          </Button>
          <p className="text-xs text-muted-foreground">
            Solo PDF, max 4 MB l&apos;uno, fino a {CARD_MAX_FILES_PER_BATCH}{" "}
            per volta
          </p>
        </div>

        {/* Il trascinamento resta per chi lavora col mouse: da 1024 in su,
            e piccolo */}
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragging(false)
            addFiles(Array.from(e.dataTransfer.files))
          }}
          className={cn(
            "hidden rounded-lg border border-dashed px-4 py-3 text-center text-xs text-muted-foreground transition-colors lg:block",
            dragging ? "border-primary bg-primary/5" : "border-muted",
          )}
        >
          oppure trascina qui i PDF
        </div>

        {files.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">{files.length} file</Badge>
            {reading ? (
              <span
                role="status"
                className="flex min-h-11 items-center gap-2 text-sm text-muted-foreground"
              >
                <Loader2 className="h-4 w-4 animate-spin" />
                Leggo i PDF… {parsedFiles.length} di {files.length}
              </span>
            ) : unread > 0 ? (
              <Button
                type="button"
                className="min-h-11"
                disabled={saving}
                onClick={() => void readFrom(files, parsedFiles.length)}
              >
                {unread === 1
                  ? "1 file non letto: riprova"
                  : `${unread} file non letti: riprova`}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={reset}
              disabled={busy}
              className="min-h-11"
            >
              <X className="h-4 w-4" />
              Svuota
            </Button>
          </div>
        ) : null}

        {/* Una riga sola per file, che si ridispone (§17.44): una scheda
            sotto 1280 e dove il riquadro è stretto, come nella pagina del
            referente; affiancata da 1280 */}
        {rows.length > 0 ? (
          <div className="@container">
            <ul className="divide-y rounded-md border">
              {rows.map((row) => (
                <CardImportRowItem
                  key={row.index}
                  row={row}
                  athletes={athletes}
                  chosenId={overrides[row.index]}
                  saved={saved[row.index]}
                  disabled={busy}
                  onChoose={(athleteId) => onChoose(row.index, athleteId)}
                  onConfirm={(athleteId) =>
                    setConfirmed((prev) => ({
                      ...prev,
                      [row.index]: athleteId,
                    }))
                  }
                  onSkip={(skip) => onSkip(row.index, skip)}
                />
              ))}
            </ul>
          </div>
        ) : null}

        {rows.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <p className="text-sm text-muted-foreground">
              {saving
                ? `Salvataggio ${progress.done} di ${progress.total}…`
                : [
                    toSave.length === 1
                      ? "1 tessera pronta"
                      : `${toSave.length} tessere pronte`,
                    toConfirm > 0 ? `${toConfirm} da confermare` : null,
                    toChoose > 0 ? `${toChoose} senza allieva` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
            </p>
            <Button
              type="button"
              onClick={onConfirm}
              disabled={busy || toSave.length === 0}
              className="min-h-11"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Conferma e salva ({toSave.length})
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}
