"use client"

import * as React from "react"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { DialogFooter } from "@/components/ui/dialog"
import { FormPanel } from "@/components/forms/form-panel"
import { UploadError } from "@/components/uploads/upload-error"
import { callAction } from "@/lib/actions/call-action"
import { UnsavedChanges } from "@/components/forms/unsaved-dialog-guard"

import { attachConsentFile } from "../consent-actions"
import { useConsentFilePicker } from "./consent-file-picker"

export type AttachableConsent = { id: string; label: string }

type Props = {
  // Il consenso dalla cui riga si è partiti, o null a dialog chiuso
  consentId: string | null
  onClose: () => void
  athleteId: string
  // I consensi dell'allieva ancora senza modulo, compreso quello di partenza
  candidates: AttachableConsent[]
}

const TITLE = "Allega il modulo firmato"
const DESCRIPTION =
  "Foto o PDF del modulo. Se copre anche altri consensi di questa allieva, spuntali: il file è uno solo."

// ─────────────────────────────────────────────────────────────────────────
// «Allega modulo»: il consenso è già registrato, il foglio arriva dopo.
// Stessa scelta del file del dialog di registrazione; le caselle sono gli
// altri consensi della stessa allieva ancora senza modulo. Niente sorelle:
// ognuna ha il suo.
// ─────────────────────────────────────────────────────────────────────────
export function ConsentAttachDialog(props: Props) {
  // Si rimonta a ogni apertura: caselle e file ripartono da capo senza
  // effetti che azzerano lo stato
  return <AttachDialogBody key={props.consentId ?? "chiuso"} {...props} />
}

function AttachDialogBody({ consentId, onClose, athleteId, candidates }: Props) {
  const open = consentId !== null
  const [busy, setBusy] = React.useState(false)
  const [submitError, setSubmitError] = React.useState<string | null>(null)
  const [selected, setSelected] = React.useState<string[]>(
    consentId ? [consentId] : [],
  )
  const picker = useConsentFilePicker(busy, "Modulo firmato", false)

  function handleOpenChange(next: boolean) {
    if (!next) onClose()
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!picker.file || selected.length === 0) return
    setBusy(true)
    setSubmitError(null)
    const fd = new FormData()
    for (const id of selected) fd.append("consentIds", id)
    fd.append("file", picker.file)
    // Sempre un esito, anche se la action si rompe o non risponde
    const result = await callAction(() => attachConsentFile(athleteId, fd))
    if (result.ok) {
      const n = result.data?.attached ?? 1
      toast.success(
        n === 1 ? "Modulo allegato" : `Modulo allegato a ${n} consensi`,
      )
      onClose()
    } else {
      setSubmitError(result.error)
      toast.error(result.error)
    }
    setBusy(false)
  }

  const body = (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <UnsavedChanges when={selected.length !== 1 || selected[0] !== consentId} />
      {picker.element}

      <div className="space-y-2">
        <p className="text-sm font-medium">Consensi che il modulo copre</p>
        <div className="grid gap-1">
          {candidates.map((c) => {
            const checked = selected.includes(c.id)
            return (
              <label
                key={c.id}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border px-3 text-sm"
              >
                <Checkbox
                  checked={checked}
                  onCheckedChange={(next) =>
                    setSelected((current) =>
                      next === true
                        ? [...current, c.id]
                        : current.filter((id) => id !== c.id),
                    )
                  }
                />
                {c.label}
              </label>
            )
          })}
        </div>
      </div>

      <UploadError message={submitError} />

      <DialogFooter>
        <Button
          type="button"
          variant="ghost"
          onClick={onClose}
          disabled={busy}
        >
          Annulla
        </Button>
        <Button
          type="submit"
          className="h-11"
          disabled={
            busy || picker.preparing || !picker.file || selected.length === 0
          }
        >
          {busy ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Caricamento...
            </>
          ) : (
            "Allega"
          )}
        </Button>
      </DialogFooter>
    </form>
  )

  return (
    <FormPanel
      open={open}
      onOpenChange={handleOpenChange}
      title={TITLE}
      description={DESCRIPTION}
    >
      {body}
    </FormPanel>
  )
}
