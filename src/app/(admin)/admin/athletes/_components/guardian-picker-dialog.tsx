"use client"

import { useEffect, useState } from "react"
import { useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AlertTriangle, Loader2, Plus, Search, UserPlus } from "lucide-react"
import { toast } from "sonner"
import { z } from "zod"
import { ParentRelationship } from "@prisma/client"

import { DuplicateDialog } from "@/components/forms/duplicate-dialog"
import { MissingEmailNotice } from "@/components/forms/missing-email-notice"
import { NoSearchMatch } from "@/components/lists/no-results"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

import {
  guardianRelationSchema,
  newGuardianParentSchema,
  type GuardianRelationValues,
} from "@/lib/schemas/guardian"
import { isSearchable } from "@/lib/search/person-search"
import { callAction } from "@/lib/actions/call-action"
import type { PersonDuplicate } from "@/lib/people/duplicates"
import { useActionPending } from "@/lib/actions/use-action-pending"
import {
  linkExistingGuardian,
  linkNewGuardian,
  searchParentsForLinking,
} from "../guardians-actions"
import { GuardianRelationFields } from "./guardian-relation-fields"

type ExistingGuardian = {
  id: string
  firstName: string
  lastName: string
  isPrimaryContact: boolean
  isPrimaryPayer: boolean
}

interface GuardianPickerDialogProps {
  athleteId: string
  existingGuardians: ExistingGuardian[]
  onSuccess?: () => void
  // Bottone di apertura alternativo: l'avviso in cima alla scheda apre questo
  // stesso dialog invece di averne uno suo
  trigger?: React.ReactNode
  // Cosa cambia per l'allieva collegando un genitore, quando cambia: lo
  // decide guardianSection, qui si mostra prima della conferma
  accessWarning?: string | null
}

function fullName(g: ExistingGuardian) {
  return `${g.firstName} ${g.lastName}`
}

const linkExistingSchema = z.object({
  parentId: z.string().uuid("Seleziona un genitore"),
  ...guardianRelationSchema.shape,
})

const linkNewSchema = z.object({
  firstName: z.string().trim().min(1, "Nome obbligatorio"),
  lastName: z.string().trim().min(1, "Cognome obbligatorio"),
  email: newGuardianParentSchema.shape.email,
  phone: newGuardianParentSchema.shape.phone,
  fiscalCode: newGuardianParentSchema.shape.fiscalCode,
  ...guardianRelationSchema.shape,
})

type LinkExistingValues = z.infer<typeof linkExistingSchema>
type LinkNewValues = z.infer<typeof linkNewSchema>

type ParentSearchResult = {
  id: string
  firstName: string
  lastName: string
  email: string | null
  phone: string | null
  _count: { athleteRelations: number }
}

export function GuardianPickerDialog({
  athleteId,
  existingGuardians,
  onSuccess,
  trigger,
  accessWarning,
}: GuardianPickerDialogProps) {
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<"existing" | "new">("existing")

  const lockedPrimaryContact = existingGuardians.find((g) => g.isPrimaryContact)
  const lockedPrimaryPayer = existingGuardians.find((g) => g.isPrimaryPayer)

  const isFirstGuardian = existingGuardians.length === 0
  const defaultRelation: GuardianRelationValues = {
    relationship: ParentRelationship.MOTHER,
    isPrimaryContact: isFirstGuardian && !lockedPrimaryContact,
    isPrimaryPayer: isFirstGuardian && !lockedPrimaryPayer,
    isPickupAuthorized: true,
    hasParentalAuthority: true,
  }

  const lockedPrimaryContactName = lockedPrimaryContact
    ? fullName(lockedPrimaryContact)
    : null
  const lockedPrimaryPayerName = lockedPrimaryPayer
    ? fullName(lockedPrimaryPayer)
    : null

  function handleSuccess() {
    setOpen(false)
    onSuccess?.()
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm">
            <Plus className="h-4 w-4" />
            Collega genitore
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Collega genitore o tutore</DialogTitle>
          <DialogDescription>
            Scegli un genitore già esistente o creane uno nuovo da collegare
            all&apos;allieva.
          </DialogDescription>
        </DialogHeader>

        {accessWarning ? (
          <div className="flex items-start gap-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-950/30">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-300" />
            <div className="space-y-1">
              <p className="font-semibold text-amber-900 dark:text-amber-100">
                Cosa cambia per l&apos;allieva
              </p>
              <p className="text-amber-800 dark:text-amber-200">
                {accessWarning}
              </p>
            </div>
          </div>
        ) : null}

        <Tabs
          value={tab}
          onValueChange={(v) => setTab(v as "existing" | "new")}
        >
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="existing">
              <Search className="h-4 w-4 mr-2" />
              Esistente
            </TabsTrigger>
            <TabsTrigger value="new">
              <UserPlus className="h-4 w-4 mr-2" />
              Nuovo
            </TabsTrigger>
          </TabsList>

          <TabsContent value="existing" className="space-y-4 mt-4">
            <ExistingParentForm
              athleteId={athleteId}
              defaultRelation={defaultRelation}
              lockedPrimaryContactName={lockedPrimaryContactName}
              lockedPrimaryPayerName={lockedPrimaryPayerName}
              onSuccess={handleSuccess}
            />
          </TabsContent>

          <TabsContent value="new" className="space-y-4 mt-4">
            <NewParentForm
              athleteId={athleteId}
              defaultRelation={defaultRelation}
              lockedPrimaryContactName={lockedPrimaryContactName}
              lockedPrimaryPayerName={lockedPrimaryPayerName}
              onSuccess={handleSuccess}
            />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}

function ExistingParentForm({
  athleteId,
  defaultRelation,
  lockedPrimaryContactName,
  lockedPrimaryPayerName,
  onSuccess,
}: {
  athleteId: string
  defaultRelation: GuardianRelationValues
  lockedPrimaryContactName: string | null
  lockedPrimaryPayerName: string | null
  onSuccess: () => void
}) {
  const [isPending, startTransition] = useActionPending()
  const [search, setSearch] = useState("")
  const [results, setResults] = useState<ParentSearchResult[]>([])
  const [isSearching, setIsSearching] = useState(false)

  const form = useForm<LinkExistingValues>({
    resolver: zodResolver(linkExistingSchema),
    defaultValues: { parentId: "", ...defaultRelation },
  })

  const selectedParentId = useWatch({ control: form.control, name: "parentId" })

  // Appena cambia il testo: «Ricerca in corso», o elenco vuoto se è troppo
  // corto. Durante il render e non nell'effetto, che pensa solo alla ricerca
  const [lastSearch, setLastSearch] = useState(search)
  if (search !== lastSearch) {
    setLastSearch(search)
    const searchable = isSearchable(search.trim())
    setIsSearching(searchable)
    if (!searchable) setResults([])
  }

  useEffect(() => {
    const trimmed = search.trim()
    if (!isSearchable(trimmed)) return
    let superseded = false
    const timer = setTimeout(async () => {
      const found = await callAction(async () => ({
        ok: true as const,
        parents: await searchParentsForLinking(athleteId, trimmed),
      }))
      // Una risposta vecchia non deve sovrascrivere una ricerca più recente:
      // un «Nessun genitore trovato» sbagliato fa creare un doppione
      if (superseded) return
      setResults(found.ok ? found.parents : [])
      if (!found.ok) toast.error(found.error)
      setIsSearching(false)
    }, 300)
    return () => {
      superseded = true
      clearTimeout(timer)
    }
  }, [search, athleteId])

  function onSubmit(values: LinkExistingValues) {
    const { parentId, ...relation } = values
    startTransition(async () => {
      const result = await callAction(() => linkExistingGuardian(athleteId, parentId, relation))
      if (result.ok) {
        toast.success("Genitore collegato")
        form.reset()
        setSearch("")
        setResults([])
        onSuccess()
      } else {
        toast.error(result.error)
      }
    })
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <div className="space-y-2">
          <FormLabel>Cerca genitore</FormLabel>
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nome, cognome o email..."
            autoComplete="off"
          />
          {isSearching && (
            <p className="text-xs text-muted-foreground">Ricerca in corso...</p>
          )}
          {!isSearching &&
            isSearchable(search) &&
            results.length === 0 && (
              <div className="rounded-md border">
                <NoSearchMatch query={search} onClear={() => setSearch("")} />
                <p className="px-3 pb-4 text-center text-xs text-muted-foreground">
                  Ricontrolla com&apos;è scritto il nome, o cerca solo il
                  cognome. Se non c&apos;è davvero, aggiungilo da «Nuovo».
                </p>
              </div>
            )}
          {results.length > 0 && (
            <ul className="max-h-48 overflow-y-auto rounded-md border">
              {results.map((p) => {
                const isSelected = selectedParentId === p.id
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() =>
                        form.setValue("parentId", p.id, {
                          shouldValidate: true,
                        })
                      }
                      className={`w-full text-left px-3 py-2 text-sm hover:bg-muted transition-colors ${
                        isSelected ? "bg-muted" : ""
                      }`}
                    >
                      <div className="font-medium">
                        {p.lastName} {p.firstName}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {p.email || "—"} · {p._count.athleteRelations}{" "}
                        {p._count.athleteRelations === 1
                          ? "allieva"
                          : "allieve"}{" "}
                        collegate
                      </div>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          <FormField
            control={form.control}
            name="parentId"
            render={() => (
              <FormItem>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        {selectedParentId && (
          <>
            <Separator />
            <GuardianRelationFields
              lockedPrimaryContactName={lockedPrimaryContactName}
              lockedPrimaryPayerName={lockedPrimaryPayerName}
            />
            <div className="flex sm:justify-end">
              <Button
                type="submit"
                disabled={isPending}
                className="w-full sm:w-auto"
              >
                {isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Collegamento...
                  </>
                ) : (
                  "Collega genitore"
                )}
              </Button>
            </div>
          </>
        )}
      </form>
    </Form>
  )
}

function NewParentForm({
  athleteId,
  defaultRelation,
  lockedPrimaryContactName,
  lockedPrimaryPayerName,
  onSuccess,
}: {
  athleteId: string
  defaultRelation: GuardianRelationValues
  lockedPrimaryContactName: string | null
  lockedPrimaryPayerName: string | null
  onSuccess: () => void
}) {
  const [isPending, startTransition] = useActionPending()
  const [duplicates, setDuplicates] = useState<PersonDuplicate[]>([])
  const form = useForm<LinkNewValues>({
    resolver: zodResolver(linkNewSchema),
    defaultValues: {
      firstName: "",
      lastName: "",
      email: "",
      phone: "",
      fiscalCode: "",
      ...defaultRelation,
    },
  })
  const email = useWatch({ control: form.control, name: "email" })

  function done(message: string) {
    toast.success(message)
    setDuplicates([])
    form.reset()
    onSuccess()
  }

  // «Collega lei»: vale la scheda che c'è già, con la parentela scelta qui
  function linkExisting(parentId: string) {
    const relation = guardianRelationSchema.parse(form.getValues())
    startTransition(async () => {
      const result = await callAction(() =>
        linkExistingGuardian(athleteId, parentId, relation),
      )
      if (result.ok) done("Genitore collegato")
      else toast.error(result.error)
    })
  }

  function save(values: LinkNewValues, acceptedDuplicates: string[]) {
    const { firstName, lastName, email, phone, fiscalCode, ...relation } =
      values
    startTransition(async () => {
      const result = await callAction(() => linkNewGuardian(
        athleteId,
        { firstName, lastName, email, phone, fiscalCode },
        relation,
        acceptedDuplicates
      ))
      if (result.ok) {
        done("Genitore creato e collegato")
      } else if ("duplicates" in result) {
        setDuplicates(result.duplicates)
      } else {
        toast.error(result.error)
      }
    })
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit((values) => save(values, []))} className="space-y-4">
        <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="firstName"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Nome *</FormLabel>
                <FormControl>
                  <Input {...field} autoComplete="given-name" />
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
                <FormLabel>Cognome *</FormLabel>
                <FormControl>
                  <Input {...field} autoComplete="family-name" />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Email</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                  />
                </FormControl>
                <FormMessage />
                <MissingEmailNotice email={email} />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="phone"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Telefono</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="fiscalCode"
            render={({ field }) => (
              <FormItem className="sm:col-span-2">
                <FormLabel>Codice fiscale (serve per la detrazione)</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    placeholder="16 caratteri alfanumerici"
                    autoComplete="off"
                    maxLength={16}
                    className="font-mono uppercase placeholder:font-sans placeholder:normal-case"
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <Separator />
        <GuardianRelationFields
          lockedPrimaryContactName={lockedPrimaryContactName}
          lockedPrimaryPayerName={lockedPrimaryPayerName}
        />

        <div className="flex sm:justify-end">
          <Button
            type="submit"
            disabled={isPending}
            className="w-full sm:w-auto"
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Creazione...
              </>
            ) : (
              "Crea e collega"
            )}
          </Button>
        </div>
      </form>
      <DuplicateDialog
        duplicates={duplicates}
        onClose={() => setDuplicates([])}
        createAnyway={{
          label: "Crea lo stesso",
          onClick: () =>
            save(
              form.getValues(),
              duplicates.map((d) => d.id),
            ),
        }}
        onLink={linkExisting}
        pending={isPending}
      />
    </Form>
  )
}
