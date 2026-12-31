"use client"

import { useState } from "react"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { callAction } from "@/lib/actions/call-action"
import { useActionPending } from "@/lib/actions/use-action-pending"
import type { LoginEmailChange } from "@/lib/auth/login-email-types"
import type { AccessProfileKind } from "@/lib/auth/access-status-types"

import { alignAthleteLoginEmail } from "../../athletes/actions"
import { alignParentLoginEmail } from "../../parents/actions"
import { alignTeacherLoginEmail } from "../../teachers/actions"

// Il cambio dell'email con cui una persona entra: mai in silenzio. Le due
// strade (modifica della scheda, e scheda in cui erano già diverse) usano la
// stessa finestra.

export type PendingLoginEmail<Values> = {
  change: LoginEmailChange
  values: Values
}

type Props = {
  change: LoginEmailChange | null
  pending: boolean
  onConfirm: () => void
  onCancel: () => void
}

export function LoginEmailDialog({ change, pending, onConfirm, onCancel }: Props) {
  return (
    <AlertDialog open={change !== null} onOpenChange={(open) => !open && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Cambia anche l&apos;email con cui entra</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2 break-words">
              <p>
                Adesso entra con <strong>{change?.from}</strong>. Da ora entrerà con{" "}
                <strong>{change?.to}</strong>
                {change?.active ? ", con la password di sempre." : "."}
              </p>
              <p>
                {change?.active
                  ? "Il portale non manda nessun avviso: diglielo tu."
                  : "Non ha ancora scelto la password: dopo il cambio premi «Reinvia accesso», così il link arriva all'indirizzo nuovo."}
              </p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Annulla</AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              e.preventDefault()
              onConfirm()
            }}
            disabled={pending}
          >
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Cambia email
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function AlignLoginEmailButton({
  kind,
  profileId,
  from,
  to,
  active,
}: { kind: AccessProfileKind; profileId: string } & LoginEmailChange) {
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useActionPending()

  function confirm() {
    startTransition(async () => {
      const result =
        kind === "PARENT"
          ? await callAction(() => alignParentLoginEmail(profileId))
          : kind === "TEACHER"
            ? await callAction(() => alignTeacherLoginEmail(profileId))
            : await callAction(() => alignAthleteLoginEmail(profileId))
      if (result.ok) {
        toast.success(`Da ora entra con ${to}`)
        setOpen(false)
      } else {
        toast.error(result.error)
      }
    })
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="h-auto min-h-11 whitespace-normal text-left sm:min-h-9"
        onClick={() => setOpen(true)}
      >
        Fai entrare con l&apos;email della scheda
      </Button>
      <LoginEmailDialog
        change={open ? { from, to, active } : null}
        pending={isPending}
        onConfirm={confirm}
        onCancel={() => setOpen(false)}
      />
    </>
  )
}

// «Entra con: …», quando non è l'email della scheda, con il tasto che la
// rimette uguale
export function LoginEmailNotice({
  kind,
  profileId,
  loginEmail,
  email,
  active,
}: {
  kind: AccessProfileKind
  profileId: string
  loginEmail: string | null
  email: string | null
  active: boolean
}) {
  if (!loginEmail) return null
  return (
    <div className="space-y-2 rounded-md border p-3 text-sm">
      <p className="break-words">
        <span className="font-medium">Entra con: {loginEmail}</span>
        <span className="text-muted-foreground">
          {" "}
          · è diversa dall&apos;email della scheda
        </span>
      </p>
      {email ? (
        <AlignLoginEmailButton
          kind={kind}
          profileId={profileId}
          from={loginEmail}
          to={email}
          active={active}
        />
      ) : null}
    </div>
  )
}
