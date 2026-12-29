"use client"

import { useState } from "react"
import { toast } from "sonner"

import type { AccessProfileKind } from "@/lib/auth/access-status-types"
import { callAction } from "@/lib/actions/call-action"

import { sendAthleteAccessInvite } from "../../athletes/access-actions"
import { sendAccessInvite } from "../../parents/actions"
import { sendTeacherAccessInvite } from "../../teachers/actions"

// Invio singolo di "Invia / Reinvia accesso". La action fa revalidatePath,
// quindi badge e date si aggiornano da soli dopo il toast.
export function useSendAccessInvite(kind: AccessProfileKind) {
  const [pendingId, setPendingId] = useState<string | null>(null)

  async function send(profileId: string) {
    setPendingId(profileId)
    try {
      const result =
        kind === "PARENT"
          ? await callAction(() => sendAccessInvite(profileId))
          : kind === "TEACHER"
            ? await callAction(() => sendTeacherAccessInvite(profileId))
            : await callAction(() => sendAthleteAccessInvite(profileId))

      if (result.ok) {
        toast.success(
          result.reinvite
            ? "Nuovo link di accesso inviato: quello precedente non vale più"
            : "Email di accesso inviata",
        )
      } else {
        toast.error(result.error)
      }
    } finally {
      setPendingId(null)
    }
  }

  return { send, pendingId }
}
