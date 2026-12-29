"use client"

import Link from "next/link"
import * as React from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { Loader2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { touchMacHint } from "@/lib/auth/device-hint"
import { callAction } from "@/lib/actions/call-action"

import { login } from "./actions"

const loginSchema = z.object({
  email: z
    .string()
    .min(1, { message: "Email obbligatoria" })
    .email({ message: "Email non valida" }),
  // Al login nessuna regola di lunghezza: vale quella di quando la password
  // è stata scelta, e decide Supabase. Qui solo «non vuota».
  password: z.string().min(1, { message: "Password obbligatoria" }),
})

type LoginFormValues = z.infer<typeof loginSchema>

type Props = {
  errorMessage?: string | null
  notice?: string | null
}

export function LoginForm({ errorMessage, notice }: Props) {
  const [isSubmitting, setIsSubmitting] = React.useState(false)
  // Resta scritto nel modulo: un avviso che sparisce, qui, non basta
  const [submitError, setSubmitError] = React.useState<string | null>(null)

  const form = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  })

  async function onSubmit(values: LoginFormValues) {
    setIsSubmitting(true)
    setSubmitError(null)
    const result = await callAction(() => login({ ...values, touchMac: touchMacHint() }))
    if (result?.error) {
      setSubmitError(result.error)
      setIsSubmitting(false)
    }
    // on success: server action redirects, component unmounts
  }

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle>Accesso IAD Portale</CardTitle>
        <CardDescription>
          Inserisci le tue credenziali per continuare
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {notice && !submitError ? (
          <p role="status" className="rounded-md border bg-muted/50 px-3 py-2 text-sm">
            {notice}
          </p>
        ) : null}
        {submitError ?? errorMessage ? (
          <div
            role="alert"
            className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
          >
            {submitError ?? errorMessage}
          </div>
        ) : null}

        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className="space-y-4"
            noValidate
          >
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Email</FormLabel>
                  <FormControl>
                    <Input
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      placeholder="es. nome@esempio.it"
                      disabled={isSubmitting}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Password</FormLabel>
                  <FormControl>
                    <Input
                      type="password"
                      autoComplete="current-password"
                      disabled={isSubmitting}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <Button
              type="submit"
              className="w-full min-h-11"
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Accesso in corso...
                </>
              ) : (
                "Accedi"
              )}
            </Button>
          </form>
        </Form>

        <Link
          href="/password-dimenticata"
          className="block min-h-11 py-3 text-center text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          Password dimenticata o primo accesso con link scaduto?
        </Link>
      </CardContent>
    </Card>
  )
}
