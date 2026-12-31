"use client"

import { useState } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Gender, type ParentRelationship } from "@prisma/client"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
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
import { Separator } from "@/components/ui/separator"
import { DuplicateDialog } from "@/components/forms/duplicate-dialog"
import { AnagraficaCompletaSection } from "@/components/forms/anagrafica-completa-section"
import {
  EMPTY_NEW_ATHLETE_CERTIFICATE,
  isNewAthleteCertificateEmpty,
  newAthleteCertificateError,
  newAthleteCertificateFormData,
  NO_CERTIFICATE_FILE_PROBLEM,
  type CertificateFileState,
  type NewAthleteCertificate,
} from "@/lib/medical-certificates/new-athlete-certificate"
import {
  athleteFormSchema,
  genderOptions,
  type AthleteCreateValues,
} from "@/lib/schemas/athlete"
import { relationshipOptions } from "@/lib/schemas/guardian"
import type { PersonDuplicate } from "@/lib/people/duplicates"
import { callAction } from "@/lib/actions/call-action"
import { useActionPending } from "@/lib/actions/use-action-pending"
import { useFormErrorGuide } from "@/lib/forms/use-form-error-guide"
import { UnsavedChanges } from "@/components/forms/unsaved-dialog-guard"

import {
  LoginEmailDialog,
  type PendingLoginEmail,
} from "../../_components/access/login-email-dialog"
import { createMedicalCertificate } from "../[id]/medical-cert-actions"
import { createAthlete, updateAthlete } from "../actions"
import { AthleteContactFields } from "./athlete-contact-fields"
import { NewAthleteCertificateFields } from "./new-athlete-certificate-fields"

export interface AthleteFormProps {
  mode: "create" | "edit"
  defaultValues?: Partial<AthleteCreateValues>
  athleteId?: string
  // L'allieva ha già un account suo: l'email non si può togliere
  hasAccess?: boolean
  // Genitori collegati: decide se i contatti dell'allieva sono un dettaglio
  // o l'unico recapito. In creazione è sempre 0 — i genitori si collegano
  // dopo, dalla scheda dell'allieva — tranne con «Aggiungi figlia».
  linkedParents?: number
  // Creazione dalla scheda di un genitore: l'allieva nasce già collegata.
  // null = parentela ancora da scegliere
  guardian?: { id: string; name: string; relationship: ParentRelationship | null }
  // «Completa l'anagrafica»: codice fiscale e residenza già in vista
  anagraficaOpen?: boolean
  // In creazione riceve l'id della nuova allieva, così chi apre il form può
  // portare subito alla sua scheda
  onSuccess?: (athleteId?: string) => void
}

export function AthleteForm({
  mode,
  defaultValues,
  athleteId,
  hasAccess = false,
  linkedParents = 0,
  guardian,
  anagraficaOpen = false,
  onSuccess,
}: AthleteFormProps) {
  const [isPending, startTransition] = useActionPending()
  const [duplicates, setDuplicates] = useState<PersonDuplicate[]>([])
  const [relationship, setRelationship] = useState(
    guardian?.relationship ?? null,
  )
  const [relationshipMissing, setRelationshipMissing] = useState(false)
  const [certificate, setCertificate] = useState<NewAthleteCertificate>(
    EMPTY_NEW_ATHLETE_CERTIFICATE,
  )
  const [certificateFile, setCertificateFile] = useState<CertificateFileState>(
    NO_CERTIFICATE_FILE_PROBLEM,
  )
  const [certificateError, setCertificateError] = useState<string | null>(
    null,
  )

  const form = useForm<AthleteCreateValues>({
    resolver: zodResolver(athleteFormSchema({ hasAccess })),
    shouldFocusError: false,
    defaultValues: {
      firstName: "",
      lastName: "",
      dateOfBirth: undefined as unknown as Date,
      gender: Gender.F,
      email: "",
      phone: "",
      fiscalCode: "",
      placeOfBirth: "",
      provinceOfBirth: "",
      residenceStreet: "",
      residenceNumber: "",
      residenceCity: "",
      residenceProvince: "",
      residenceCap: "",
      instructorNotes: "",
      ...defaultValues,
    },
  })

  const { formRef, onInvalid } = useFormErrorGuide(form.control)

  const [loginEmail, setLoginEmail] =
    useState<PendingLoginEmail<AthleteCreateValues> | null>(null)

  function onSubmit(values: AthleteCreateValues) {
    save(values, [])
  }

  function save(values: AthleteCreateValues, acceptedDuplicates: string[]) {
    if (mode === "edit") {
      startTransition(async () => {
        const result = await callAction(() => updateAthlete(athleteId!, values))
        if ("loginEmail" in result) {
          setLoginEmail({ change: result.loginEmail, values })
          return
        }
        if (result.ok) {
          toast.success("Modifiche salvate")
          onSuccess?.()
        } else if ("duplicates" in result) {
          setDuplicates(result.duplicates)
        } else {
          toast.error(result.error)
        }
      })
      return
    }

    if (guardian && !relationship) {
      setRelationshipMissing(true)
      return
    }

    // Foto non ancora pronta, o file rifiutato: il tasto è spento, questo
    // vale per ogni altra strada
    if (certificateFile.kind !== "ok") return

    // Certificato compilato a metà: si corregge prima di creare l'allieva
    const certError = newAthleteCertificateError(certificate)
    if (certError) {
      setCertificateError(certError)
      return
    }
    const withCertificate = !isNewAthleteCertificateEmpty(certificate)

    startTransition(async () => {
      const result = await callAction(() =>
        createAthlete(values, {
          acceptedDuplicates,
          guardian:
            guardian && relationship
              ? { parentId: guardian.id, relationship }
              : undefined,
        }),
      )
      if (!result.ok) {
        if ("duplicates" in result) setDuplicates(result.duplicates)
        else toast.error(result.error)
        return
      }
      setDuplicates([])

      // Il certificato si salva dopo l'allieva: se fallisce, l'allieva resta
      const newAthleteId = result.data?.id
      let certificateFailure: string | null = null
      if (withCertificate && newAthleteId) {
        // Sempre un esito, anche se la action si rompe o non risponde
        const saved = await callAction(() =>
          createMedicalCertificate(
            newAthleteId,
            newAthleteCertificateFormData(certificate),
          ),
        )
        if (!saved.ok) certificateFailure = saved.error
      }

      if (certificateFailure) {
        toast.warning("Allieva aggiunta, certificato non salvato", {
          description: `${certificateFailure.replace(/\.$/, "")}. Caricalo dalla scheda dell'allieva.`,
        })
      } else {
        toast.success(
          withCertificate ? "Allieva e certificato aggiunti" : "Allieva aggiunta",
        )
      }
      form.reset()
      setCertificate(EMPTY_NEW_ATHLETE_CERTIFICATE)
      setCertificateFile(NO_CERTIFICATE_FILE_PROBLEM)
      // Anche quando il certificato non è stato salvato: l'allieva c'è, e la
      // sua scheda è il posto da cui completarla
      onSuccess?.(newAthleteId)
    })
  }

  // Secondo passaggio: l'admin ha letto con quale email entrerà
  function confirmLoginEmail() {
    if (!loginEmail) return
    const { values } = loginEmail
    startTransition(async () => {
      const result = await callAction(() =>
        updateAthlete(athleteId!, values, { loginEmailConfirmed: true }),
      )
      setLoginEmail(null)
      if (result.ok) {
        toast.success("Modifiche salvate", {
          description: `Da ora entra con ${values.email}.`,
        })
        onSuccess?.()
      } else {
        toast.error(result.error)
      }
    })
  }

  const submitLabel =
    mode === "create" ? "Aggiungi allieva" : "Salva modifiche"

  return (
    <Form {...form}>
      <UnsavedChanges when={!isNewAthleteCertificateEmpty(certificate)} />
      <form
        ref={formRef}
        onSubmit={form.handleSubmit(onSubmit, onInvalid)}
        className="space-y-6"
        noValidate
      >
        <LoginEmailDialog
          change={loginEmail?.change ?? null}
          pending={isPending}
          onConfirm={confirmLoginEmail}
          onCancel={() => setLoginEmail(null)}
        />
        {guardian ? (
          <div className="space-y-2">
            <Label htmlFor="guardian-relationship">
              Grado di parentela di {guardian.name}
            </Label>
            <Select
              value={relationship ?? ""}
              onValueChange={(value) => {
                setRelationship(value as ParentRelationship)
                setRelationshipMissing(false)
              }}
            >
              <SelectTrigger
                id="guardian-relationship"
                aria-invalid={relationshipMissing}
              >
                <SelectValue placeholder="Scegli il grado di parentela" />
              </SelectTrigger>
              <SelectContent>
                {relationshipOptions.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {relationshipMissing ? (
              <p className="text-sm text-destructive">
                Scegli il grado di parentela
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="firstName"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Nome</FormLabel>
                <FormControl>
                  <Input autoComplete="given-name" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="lastName"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Cognome</FormLabel>
                <FormControl>
                  <Input autoComplete="family-name" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="dateOfBirth"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Data di nascita</FormLabel>
                <FormControl>
                  <Input
                    type="date"
                    autoComplete="bday"
                    value={
                      field.value instanceof Date
                        ? field.value.toISOString().split("T")[0]
                        : (field.value ?? "")
                    }
                    onChange={(e) => {
                      const val = e.target.value
                      field.onChange(val ? new Date(val) : undefined)
                    }}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="gender"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Sesso</FormLabel>
                <Select
                  onValueChange={field.onChange}
                  defaultValue={field.value}
                >
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {genderOptions.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <Separator />

        <AthleteContactFields
          linkedParents={linkedParents}
          hasAccess={hasAccess}
        />

        <Separator />

        <AnagraficaCompletaSection
          personLabel="allieva"
          defaultOpen={anagraficaOpen}
        />

        <Separator />

        {mode === "create" ? (
          <>
            <NewAthleteCertificateFields
              value={certificate}
              onChange={(update) => {
                setCertificate(update)
                setCertificateError(null)
              }}
              fileState={certificateFile}
              onFileStateChange={setCertificateFile}
              error={certificateError}
              disabled={isPending}
            />
            <Separator />
          </>
        ) : null}

        <FormField
          control={form.control}
          name="instructorNotes"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Note</FormLabel>
              <FormControl>
                <Textarea
                  placeholder="Note generali sull'allieva (opzionale)"
                  rows={3}
                  {...field}
                />
              </FormControl>
              <FormDescription>
                Note visibili solo allo staff. Non usare per dati medici
                (verranno gestiti separatamente).
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="flex flex-col gap-2 sm:items-end">
          {certificateFile.kind === "rejected" ? (
            <p className="text-xs text-destructive">
              Il file del certificato non va bene: sistemalo qui sopra per
              salvare.
            </p>
          ) : null}
          <Button
            type="submit"
            disabled={isPending || certificateFile.kind !== "ok"}
            className="w-full sm:w-auto"
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Salvataggio...
              </>
            ) : certificateFile.kind === "preparing" ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Preparo la foto…
              </>
            ) : (
              submitLabel
            )}
          </Button>
        </div>
      </form>
      <DuplicateDialog
        duplicates={duplicates}
        onClose={() => setDuplicates([])}
        createAnyway={
          mode === "create"
            ? {
                label: "È un'altra persona",
                onClick: () =>
                  save(
                    form.getValues(),
                    duplicates.map((d) => d.id),
                  ),
              }
            : undefined
        }
        pending={isPending}
      />
    </Form>
  )
}
