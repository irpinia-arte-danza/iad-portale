"use client"

import { GeistSans } from "geist/font/sans"

import { ErrorPage } from "@/components/errors/error-page"
import { DEFAULT_THEME } from "@/lib/theme/theme-config"

import "./globals.css"

// L'ultima rete: si è rotto il layout di tutto il sito, quindi html, stili e
// tema vanno rimessi qui. Il tema è quello di partenza, scuro.
export default function GlobalError(props: {
  error: Error & { digest?: string }
  retry: () => void
}) {
  return (
    <html
      lang="it"
      className={`${GeistSans.variable} ${DEFAULT_THEME} h-full antialiased`}
      style={{ colorScheme: DEFAULT_THEME }}
    >
      <body className="flex min-h-full flex-col bg-background text-foreground">
        <title>Qualcosa non ha funzionato</title>
        <ErrorPage {...props} />
      </body>
    </html>
  )
}
