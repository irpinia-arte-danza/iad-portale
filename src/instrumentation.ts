import type { Instrumentation } from "next"

import { logError } from "@/lib/logging/log-error"

// Ogni errore non gestito del server (pagine, server action, route) finisce
// nei log con il punto in cui è nato e il digest che arriva al browser. Si
// scrive il percorso generico («/admin/athletes/[id]») e non l'indirizzo
// chiesto, che può contenere id, nomi cercati o link personali.
// Chi cambia pagina mentre questa si sta ancora caricando chiude la
// connessione: React lo segnala come errore, ma non si è rotto niente.
const CLIENT_LEFT_MESSAGE = "The destination stream closed early."

export const onRequestError: Instrumentation.onRequestError = (
  error,
  request,
  context,
) => {
  if (error instanceof Error && error.message === CLIENT_LEFT_MESSAGE) return

  const digest =
    typeof error === "object" && error !== null && "digest" in error
      ? String(error.digest)
      : undefined
  logError("[server] errore non gestito", error, {
    route: context.routePath,
    type: context.routeType,
    method: request.method,
    digest,
  })
}
