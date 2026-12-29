import "server-only"

import { NextResponse, type NextRequest } from "next/server"

import { logError } from "@/lib/logging/log-error"
import { createClient } from "@/lib/supabase/server"

import { NO_ACCESS_ROUTE, resolveAccountState, type AccountState } from "./account-state"
import { recoveryPassIsValid, sessionLevelOf } from "./mfa"
import { adminGate, MFA_VERIFY_PATH } from "./mfa-gate"
import { RECOVERY_PASS_COOKIE } from "./mfa-recovery-pass"
import { isAuthOutage, unavailablePage, withAccessTimeout } from "./unavailable-page"

export type ActiveAccount = Extract<AccountState, { state: "ok" }>

export type RouteAccount =
  | { ok: true; account: ActiveAccount }
  | { ok: false; response: NextResponse }

// ─────────────────────────────────────────────────────────────────────────
// Chi sta chiedendo un file da una route fuori da /admin (/ricevute/…).
//
// Il proxy controlla il secondo fattore solo dentro /admin, e queste route
// servono sia l'admin sia i genitori: il controllo va fatto qui, con la
// stessa adminGate. Un admin con la sola password va alla verifica; genitori
// e allieve passano come prima, e il loro ambito lo controlla la route.
// ─────────────────────────────────────────────────────────────────────────
export async function accountForRoute(request: NextRequest): Promise<RouteAccount> {
  const { origin } = request.nextUrl
  const to = (path: string): RouteAccount => ({
    ok: false,
    response: NextResponse.redirect(`${origin}${path}`),
  })

  try {
    return await withAccessTimeout(
      (async (): Promise<RouteAccount> => {
        const supabase = await createClient()
        const {
          data: { user },
          error,
        } = await supabase.auth.getUser()
        if (isAuthOutage(error)) throw error
        if (!user) return to("/login")

        const account = await resolveAccountState(user.id)
        if (account.state === "blocked") return to(NO_ACCESS_ROUTE)

        const level = await sessionLevelOf(supabase)
        const recoveryPass = recoveryPassIsValid(
          request.cookies.get(RECOVERY_PASS_COOKIE)?.value,
          account.userId,
          level.sessionId,
        )
        if (adminGate({ role: account.role, aal: level.aal, recoveryPass }) !== "ok") {
          return to(MFA_VERIFY_PATH)
        }
        return { ok: true, account }
      })(),
    )
  } catch (error) {
    logError("[route] controllo degli accessi non riuscito", error)
    return { ok: false, response: unavailablePage() }
  }
}
