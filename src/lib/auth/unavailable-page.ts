import { NextResponse } from "next/server"

import { DARK_THEME_COLOR } from "./confirm-page"

// ─────────────────────────────────────────────────────────────────────────
// Database o Supabase non rispondono: il controllo degli accessi non si può
// fare, quindi nessuno entra e lo si dice in italiano. HTML fisso, senza
// React né database: deve uscire anche quando tutto il resto è giù. La
// usano il proxy e le route dei PDF.
// ─────────────────────────────────────────────────────────────────────────

export const UNAVAILABLE_MESSAGE =
  "Portale momentaneamente non raggiungibile, riprova fra qualche minuto."

export function unavailablePage(): NextResponse {
  const html = `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="${DARK_THEME_COLOR}">
<title>Portale non raggiungibile</title>
<style>
body{margin:0;padding:16px;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:${DARK_THEME_COLOR};color:#fafafa}
main{max-width:420px;margin:12vh auto 0;background:#171717;border:1px solid #2e2e2e;border-radius:12px;padding:24px}
h1{font-size:18px;margin:0 0 8px}
p{font-size:15px;line-height:1.5;margin:0 0 16px;color:#d4d4d4}
a{display:block;box-sizing:border-box;min-height:44px;padding:12px 16px;border-radius:8px;background:#e5e5e5;color:#171717;font-size:15px;font-weight:600;text-align:center;text-decoration:none}
</style>
</head>
<body>
<main>
<h1>Un momento di pazienza</h1>
<p>${UNAVAILABLE_MESSAGE}</p>
<a href="">Riprova</a>
</main>
</body>
</html>`
  return new NextResponse(html, {
    status: 503,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "Retry-After": "120",
      "X-Content-Type-Options": "nosniff",
    },
  })
}

// Supabase non raggiungibile, diverso da «sessione non valida». supabase-js
// non lancia: restituisce user null e uno di questi errori, che senza
// guardarlo sembrerebbe un utente uscito.
export function isAuthOutage(error: unknown): boolean {
  if (!error || typeof error !== "object") return false
  const e = error as { name?: unknown; status?: unknown }
  return (
    e.name === "AuthRetryableFetchError" ||
    (typeof e.status === "number" && e.status >= 500)
  )
}

export const ACCESS_CHECK_TIMEOUT_MS = 10_000

// Un servizio che accetta la connessione e poi tace conta come uno spento
export async function withAccessTimeout<T>(
  check: Promise<T>,
  timeoutMs: number = ACCESS_CHECK_TIMEOUT_MS,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error("controllo degli accessi: nessuna risposta")),
      timeoutMs,
    )
  })
  try {
    return await Promise.race([check, timeout])
  } finally {
    clearTimeout(timer)
  }
}
