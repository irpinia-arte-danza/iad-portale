import { unstable_rethrow } from "next/navigation"

import {
  CONNECTION_ERROR_MESSAGE,
  GENERIC_ERROR_MESSAGE,
  userFacingText,
} from "@/lib/errors"
import { logError } from "@/lib/logging/log-error"
import { formatMegabytes, UPLOAD_MAX_BYTES } from "@/lib/uploads/upload-limits"

// ─────────────────────────────────────────────────────────────────────────
// Una server action chiamata dal browser, in modo che finisca sempre.
//
// Una chiamata nuda si rompe quando cade la rete o il server risponde 500:
// dentro una transizione l'errore arriva alla pagina e la porta via con i
// dati scritti nel modulo; fuori, la rotella resta accesa. Qui ogni esito è
// un valore: quello della action, o un ActionFailure con un messaggio in
// italiano. Mai una promessa rotta, mai una che non torna.
//
//   const result = await callAction(() => updateParent(id, values))
//   if (!result.ok) toast.error(result.error)
//
// Per una action che torna un dato e non un ActionResult:
//   await callAction(async () => ({ ok: true as const, data: await search(q) }))
//
// Passano solo redirect() e notFound(), che per Next sono errori.
//
// La action non si può annullare: dopo il timeout può ancora arrivare in
// fondo, e la risposta si ignora. Per questo il messaggio della connessione
// dice di controllare prima di riprovare. Il segno di attesa si tiene con
// useActionPending, non con useTransition (il perché è scritto lì).
//
// src/lib/actions/call-sites.test.ts vieta le chiamate nude nei componenti
// client.
// ─────────────────────────────────────────────────────────────────────────

export const ACTION_TIMEOUT_MS = 30_000

export const TOO_LARGE_MESSAGE = `Il server ha rifiutato il file perché troppo grande (massimo ${formatMegabytes(UPLOAD_MAX_BYTES)} MB).`

export type ActionFailure = {
  ok: false
  error: string
  // connection: non si sa se la action è arrivata in fondo
  // server: la action è stata rifiutata o si è rotta
  failure: "connection" | "server"
}

export class ActionTimeoutError extends Error {
  constructor() {
    super("action timeout")
    this.name = "ActionTimeoutError"
  }
}

// I testi del browser quando cade la rete (Safari «Load failed», Chrome
// «Failed to fetch», Firefox «NetworkError») e di React quando la risposta
// si interrompe a metà («Connection closed.»)
const NETWORK_ERROR =
  /load failed|failed to fetch|network ?error|network request failed|network connection was lost|appears to be offline|connection closed/i
// Next («Body exceeded 1 MB limit») e Vercel (413 FUNCTION_PAYLOAD_TOO_LARGE)
const TOO_LARGE_ERROR =
  /body exceeded|payload too large|payload_too_large|request entity too large|\b413\b/i

export function actionFailure(error: unknown): ActionFailure {
  const real = userFacingText(error)
  if (real) return { ok: false, error: real, failure: "server" }

  const message =
    error instanceof Error ? error.message : typeof error === "string" ? error : ""
  if (error instanceof ActionTimeoutError || NETWORK_ERROR.test(message)) {
    return { ok: false, error: CONNECTION_ERROR_MESSAGE, failure: "connection" }
  }
  if (TOO_LARGE_ERROR.test(message)) {
    return { ok: false, error: TOO_LARGE_MESSAGE, failure: "server" }
  }
  return { ok: false, error: GENERIC_ERROR_MESSAGE, failure: "server" }
}

export async function callAction<T>(
  call: () => Promise<T>,
  timeoutMs: number = ACTION_TIMEOUT_MS,
): Promise<T | ActionFailure> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ActionTimeoutError()), timeoutMs)
  })
  try {
    return await Promise.race([call(), timeout])
  } catch (error) {
    unstable_rethrow(error)
    logError("[action] chiamata fallita", error)
    return actionFailure(error)
  } finally {
    clearTimeout(timer)
  }
}

// La connessione è caduta e la action potrebbe essere arrivata in fondo
export function isConnectionFailure(result: unknown): boolean {
  return (
    typeof result === "object" &&
    result !== null &&
    "failure" in result &&
    result.failure === "connection"
  )
}
