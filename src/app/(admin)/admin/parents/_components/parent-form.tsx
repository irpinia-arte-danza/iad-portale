"use client"

import { useState } from "react"
import { useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"

import { createParent, updateParent } from "../actions"
import {
  LoginEmailDialog,
  type PendingLoginEmail,
} from "../../_components/access/login-email-dialog"
import {
  parentFormSchema,
  type ParentCreateValues,
} from "@/lib/schemas/parent"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { Separator } from "@/components/ui/separator"
import { AnagraficaCompletaSection } from "@/components/forms/anagrafica-completa-section"
import { DuplicateDialog } from "@/components/forms/duplicate-dialog"
import { MissingEmailNotice } from "@/components/forms/missing-email-notice"
import { callAction } from "@/lib/actions/call-action"
import { useActionPending } from "@/lib/actions/use-action-pending"
import type { PersonDuplicate } from "@/lib/people/duplicates"
import { useFormErrorGuide } from "@/lib/forms/use-form-error-guide"

interface ParentFormProps {
  mode: "create" | "edit"
  defaultValues?: Partial<ParentCreateValues>
  parentId?: string
  // Il genitore ha già un account: l'email non si può togliere
  hasAccess?: boolean
  // Dal passo «Completa i dati» di un'allieva: la sezione è già aperta
  anagraficaOpen?: boolean
  onSuccess?: () => void
}

export function ParentForm({
  mode,
  defaultValues,
  parentId,
  hasAccess = false,
  anagraficaOpen = false,
  onSuccess,
}: ParentFormProps) {
  const [isPending, startTransition] = useActionPending()
  const [duplicates, setDuplicates] = useState<PersonDuplicate[]>([])

  const form = useForm<ParentCreateValues>({
    resolver: zodResolver(parentFormSchema({ hasAccess })),
    shouldFocusError: false,
    defaultValues: {
      firstName: "",
      lastName: "",
      email: "",
      phone: "",
      receivesEmailCommunications: true,
      remindersEnabled: true,
      dateOfBirth: undefined,
      fiscalCode: "",
      placeOfBirth: "",
      provinceOfBirth: "",
      residenceStreet: "",
      residenceNumber: "",
      residenceCity: "",
      residenceProvince: "",
      residenceCap: "",
      ...defaultValues,
    },
  })

  const email = useWatch({ control: form.control, name: "email" })
  const { formRef, onInvalid } = useFormErrorGuide(form.control)
  const [loginEmail, setLoginEmail] = useState<PendingLoginEmail<ParentCreateValues> | null>(null)

  function onSubmit(values: ParentCreateValues) {
    save(values, [])
  }

  function save(values: ParentCreateValues, acceptedDuplicates: string[]) {
    startTransition(async () => {
      if (mode === "create") {
        const result = await callAction(() =>
          createParent(values, acceptedDuplicates),
        )
        if (result.ok) {
          setDuplicates([])
          toast.success("Genitore aggiunto", {
            description:
              "Nessuna email è partita: invia l'accesso dalla lista Genitori quando i dati sono completi.",
          })
          form.reset()
          onSuccess?.()
        } else if ("duplicates" in result) {
          setDuplicates(result.duplicates)
        } else {
          toast.error(result.error)
        }
      } else {
        const result = await callAction(() => updateParent(parentId!, values))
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
      }
    })
  }

  // Secondo passaggio: l'admin ha letto con quale email entrerà
  function confirmLoginEmail() {
    if (!loginEmail) return
    const { values } = loginEmail
    startTransition(async () => {
      const result = await callAction(() =>
        updateParent(parentId!, values, { loginEmailConfirmed: true }),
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
    mode === "create" ? "Aggiungi genitore" : "Salva modifiche"

  return (
    <Form {...form}>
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

        <FormField
          control={form.control}
          name="email"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{hasAccess ? "Email *" : "Email"}</FormLabel>
              <FormControl>
                <Input
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  {...field}
                />
              </FormControl>
              <FormMessage />
              {hasAccess ? null : <MissingEmailNotice email={email} />}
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
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="es. +39 333 1234567"
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <Separator />

        <AnagraficaCompletaSection
          personLabel="genitore"
          showDateOfBirth
          defaultOpen={anagraficaOpen}
        />

        <Separator />

        <div className="space-y-4">
          <h3 className="text-sm font-medium">Preferenze</h3>

          <FormField
            control={form.control}
            name="receivesEmailCommunications"
            render={({ field }) => (
              <FormItem className="flex flex-row items-start gap-3 space-y-0">
                <FormControl>
                  <Checkbox
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                </FormControl>
                <div className="space-y-1 leading-none">
                  <FormLabel className="cursor-pointer">
                    Riceve comunicazioni email
                  </FormLabel>
                  <FormDescription>
                    Broadcast e avvisi generali dall&apos;associazione.
                  </FormDescription>
                </div>
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="remindersEnabled"
            render={({ field }) => (
              <FormItem className="flex flex-row items-start gap-3 space-y-0">
                <FormControl>
                  <Checkbox
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                </FormControl>
                <div className="space-y-1 leading-none">
                  <FormLabel className="cursor-pointer">
                    Riceve solleciti pagamento
                  </FormLabel>
                  <FormDescription>
                    Email automatiche per contributi in scadenza o in ritardo.
                  </FormDescription>
                </div>
              </FormItem>
            )}
          />
        </div>

        <div className="flex sm:justify-end">
          <Button
            type="submit"
            disabled={isPending}
            className="w-full sm:w-auto"
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Salvataggio...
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
                label: "Crea lo stesso",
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
