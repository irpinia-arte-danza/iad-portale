"use client"

import { useState } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"

import {
  teacherFormSchema,
  type TeacherCreateValues,
} from "@/lib/schemas/teacher"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { callAction } from "@/lib/actions/call-action"
import { useActionPending } from "@/lib/actions/use-action-pending"

import {
  LoginEmailDialog,
  type PendingLoginEmail,
} from "../../_components/access/login-email-dialog"
import { createTeacher, updateTeacher } from "../actions"

interface TeacherFormProps {
  mode: "create" | "edit"
  defaultValues?: Partial<TeacherCreateValues>
  teacherId?: string
  // L'insegnante ha già un account: l'email non si può togliere
  hasAccess?: boolean
  onSuccess?: () => void
}

export function TeacherForm({
  mode,
  defaultValues,
  teacherId,
  hasAccess = false,
  onSuccess,
}: TeacherFormProps) {
  const [isPending, startTransition] = useActionPending()

  const form = useForm<TeacherCreateValues>({
    resolver: zodResolver(teacherFormSchema({ hasAccess })),
    defaultValues: {
      firstName: "",
      lastName: "",
      email: "",
      phone: "",
      fiscalCode: "",
      qualifications: "",
      ...defaultValues,
    },
  })

  const [loginEmail, setLoginEmail] =
    useState<PendingLoginEmail<TeacherCreateValues> | null>(null)

  function onSubmit(values: TeacherCreateValues) {
    startTransition(async () => {
      if (mode === "create") {
        const result = await callAction(() => createTeacher(values))
        if (result.ok) {
          toast.success("Insegnante aggiunto", {
            description:
              "Nessuna email è partita: invia l'accesso dalla lista Insegnanti quando i corsi sono assegnati.",
          })
          form.reset()
          onSuccess?.()
        } else {
          toast.error(result.error)
        }
      } else {
        const result = await callAction(() => updateTeacher(teacherId!, values))
        if ("loginEmail" in result) {
          setLoginEmail({ change: result.loginEmail, values })
          return
        }
        if (result.ok) {
          toast.success("Modifiche salvate")
          onSuccess?.()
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
        updateTeacher(teacherId!, values, { loginEmailConfirmed: true }),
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
    mode === "create" ? "Aggiungi insegnante" : "Salva modifiche"

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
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
                  value={field.value ?? ""}
                />
              </FormControl>
              <FormMessage />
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
                  value={field.value ?? ""}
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
            <FormItem>
              <FormLabel>Codice fiscale</FormLabel>
              <FormControl>
                <Input
                  placeholder="16 caratteri alfanumerici"
                  autoComplete="off"
                  className="uppercase"
                  {...field}
                  value={field.value ?? ""}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="qualifications"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Qualifiche / Specialità</FormLabel>
              <FormControl>
                <Textarea
                  placeholder="Es. Danza Classica, Danza Moderna, Propedeutica"
                  rows={3}
                  {...field}
                  value={field.value ?? ""}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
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
                Salvataggio...
              </>
            ) : (
              submitLabel
            )}
          </Button>
        </div>
      </form>
    </Form>
  )
}
