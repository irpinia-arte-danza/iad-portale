"use client"

import { useEffect } from "react"

import { isLeavingConfirmed } from "@/lib/forms/leave-guard"

const WARNING = "Hai modifiche non salvate. Vuoi davvero uscire?"

export function useBeforeUnloadGuard(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return

    function handler(event: BeforeUnloadEvent) {
      if (isLeavingConfirmed()) return
      event.preventDefault()
      event.returnValue = WARNING
      return WARNING
    }

    window.addEventListener("beforeunload", handler)
    return () => window.removeEventListener("beforeunload", handler)
  }, [enabled])
}
