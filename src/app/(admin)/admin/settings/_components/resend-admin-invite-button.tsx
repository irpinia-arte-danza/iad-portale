"use client"

import { Loader2, RefreshCw } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { callAction } from "@/lib/actions/call-action"
import { useActionPending } from "@/lib/actions/use-action-pending"

import { resendAdminInvite } from "../actions"

export function ResendAdminInviteButton({ userId, email }: { userId: string; email: string }) {
  const [isPending, startTransition] = useActionPending()

  function resend() {
    startTransition(async () => {
      const res = await callAction(() => resendAdminInvite(userId))
      if (res.ok) {
        toast.success(`Invito reinviato a ${email}`, {
          description: "Vale solo l'ultimo link mandato.",
        })
      } else {
        toast.error(res.error)
      }
    })
  }

  return (
    <Button
      variant="outline"
      size="sm"
      className="min-h-11 sm:min-h-9"
      onClick={resend}
      disabled={isPending}
    >
      {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
      Reinvia invito
    </Button>
  )
}
