"use client"

import * as React from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  MEDICAL_CERT_FILE_ACCEPT,
  medicalCertFileError,
} from "@/lib/medical-certificates/file-rules"
import { prepareCertificateFile } from "@/lib/medical-certificates/photo-resize"
import {
  DEFAULT_EXPIRY_HINT,
  EXPIRY_TOO_FAR_HINT,
  defaultExpiryFromIssue,
  isDefaultExpiry,
  isExpiryTooFar,
  shouldRefillExpiry,
} from "@/lib/medical-certificates/default-expiry"
import {
  NO_CERTIFICATE_FILE_PROBLEM,
  type CertificateFileState,
  type NewAthleteCertificate,
} from "@/lib/medical-certificates/new-athlete-certificate"
import { toDateInputValue } from "@/lib/utils/format"
import {
  MEDICAL_CERT_TYPE_LABELS,
  MEDICAL_CERT_TYPES,
  type MedicalCertType,
} from "@/lib/schemas/medical-certificate"

type Props = {
  value: NewAthleteCertificate
  // Con una funzione, mai con un valore: la foto si prepara in qualche
  // secondo e intanto si scrivono le date. Partire dal valore di quando si è
  // scelta la foto le riporterebbe indietro.
  onChange: (update: (current: NewAthleteCertificate) => NewAthleteCertificate) => void
  // Foto in preparazione o file rifiutato: chi tiene il form spegne «Salva»
  fileState: CertificateFileState
  onFileStateChange: (state: CertificateFileState) => void
  error: string | null
  disabled?: boolean
}

export function NewAthleteCertificateFields({
  value,
  onChange,
  fileState,
  onFileStateChange,
  error,
  disabled,
}: Props) {
  const preparing = fileState.kind === "preparing"
  const id = React.useId()

  // La scadenza mostrata è ancora quella calcolata? Serve alla riga di
  // spiegazione sotto il campo, che compare solo quando è precompilata.
  const expiryIsCalculated = isDefaultExpiry(value.issueDate, value.expiryDate)

  function onIssueDateChange(issueDate: string) {
    // Si ricalcola solo se la scadenza è vuota o è ancora quella proposta dal
    // rilascio precedente. Una data scritta a mano non si sovrascrive: se il
    // medico ne ha messa una più breve, è quella che vale.
    onChange((current) => ({
      ...current,
      issueDate,
      expiryDate: shouldRefillExpiry(current.issueDate, current.expiryDate)
        ? defaultExpiryFromIssue(issueDate)
        : current.expiryDate,
    }))
  }

  // Come nel dialog della scheda allieva: la foto si riduce sul dispositivo
  // (lato lungo 2000 px, JPEG), il PDF passa intatto, e il limite si
  // controlla dopo, prima di spedire
  async function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.target
    const picked = input.files?.[0] ?? null
    // Il file di prima non conta più, qualunque cosa succeda a quello nuovo
    onChange((current) => ({ ...current, file: null }))
    if (!picked) {
      onFileStateChange(NO_CERTIFICATE_FILE_PROBLEM)
      return
    }
    onFileStateChange({ kind: "preparing" })
    const prepared = await prepareCertificateFile(picked)
    const problem = prepared.ok ? medicalCertFileError(prepared.file) : prepared.error
    if (!prepared.ok || problem) {
      input.value = ""
      onFileStateChange({
        kind: "rejected",
        error: problem ?? "File non utilizzabile.",
      })
      return
    }
    onChange((current) => ({ ...current, file: prepared.file }))
    onFileStateChange(NO_CERTIFICATE_FILE_PROBLEM)
  }

  return (
    <fieldset className="space-y-4" disabled={disabled}>
      <legend className="text-sm font-medium">
        Certificato medico (facoltativo)
      </legend>
      <p className="-mt-2 text-xs text-muted-foreground">
        Se lo inserisci servono data di emissione e scadenza. Se lo lasci
        vuoto potrai caricarlo dalla scheda dell&apos;allieva.
      </p>
      <div className="space-y-2">
        <Label htmlFor={`${id}-type`}>Tipo</Label>
        <Select
          value={value.type}
          onValueChange={(type) =>
            onChange((current) => ({ ...current, type: type as MedicalCertType }))
          }
        >
          <SelectTrigger id={`${id}-type`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {MEDICAL_CERT_TYPES.map((type) => (
              <SelectItem key={type} value={type}>
                {MEDICAL_CERT_TYPE_LABELS[type]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label htmlFor={`${id}-issue`}>Emesso il</Label>
          <Input
            id={`${id}-issue`}
            type="date"
            max={toDateInputValue(new Date())}
            value={value.issueDate}
            onChange={(e) => onIssueDateChange(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${id}-expiry`}>Scade il</Label>
          <Input
            id={`${id}-expiry`}
            type="date"
            value={value.expiryDate}
            onChange={(e) => {
              const expiryDate = e.target.value
              onChange((current) => ({ ...current, expiryDate }))
            }}
          />
          {expiryIsCalculated ? (
            <p className="text-xs text-muted-foreground">
              {DEFAULT_EXPIRY_HINT}
            </p>
          ) : null}
          {isExpiryTooFar(value.issueDate, value.expiryDate) ? (
            <p className="text-xs text-status-fix">{EXPIRY_TOO_FAR_HINT}</p>
          ) : null}
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-file`}>File (PDF o foto, max 4 MB)</Label>
        <Input
          id={`${id}-file`}
          type="file"
          accept={MEDICAL_CERT_FILE_ACCEPT}
          onChange={onFileChange}
          disabled={preparing}
        />
        {preparing ? (
          <p className="text-xs text-muted-foreground">Preparo la foto…</p>
        ) : null}
        {fileState.kind === "rejected" ? (
          <div className="space-y-2" role="alert">
            <p className="text-xs text-destructive">
              {fileState.error} Scegli un altro file, oppure continua senza: lo
              carichi dopo dalla scheda dell&apos;allieva.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11"
              onClick={() => onFileStateChange(NO_CERTIFICATE_FILE_PROBLEM)}
            >
              Continua senza file
            </Button>
          </div>
        ) : null}
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </fieldset>
  )
}
