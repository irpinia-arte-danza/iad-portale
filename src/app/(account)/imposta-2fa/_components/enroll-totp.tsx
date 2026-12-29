"use client"

import * as React from "react"
import Link from "next/link"
import { Check, Copy, Loader2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { callAction, isConnectionFailure } from "@/lib/actions/call-action"
import { touchMacHint } from "@/lib/auth/device-hint"
import type { EnrollmentStart } from "@/lib/auth/mfa"
import type { ActionResult } from "@/lib/schemas/common"

import {
  completeSecondFactorEnrollment,
  startSecondFactorEnrollment,
} from "../actions"

type Step =
  | { kind: "confirm" }
  | { kind: "loading" }
  | { kind: "failed"; message: string }
  | { kind: "scan"; factorId: string; qrCode: string; secret: string }
  | { kind: "codes"; recoveryCodes: string[] }

function stepAfterStart(result: ActionResult<EnrollmentStart>): Step {
  if (result.ok && result.data) return { kind: "scan", ...result.data }
  return { kind: "failed", message: result.ok ? "Riprova" : result.error }
}

// ─────────────────────────────────────────────────────────────────────────
// Tre passi, uno alla volta: inquadra il QR, scrivi i sei numeri, salva i
// codici di recupero. Testi per chi non ha mai sentito parlare di «TOTP».
//
// `removesOldFirst`: chi è entrato con un codice di recupero deve scollegare
// l'app di prima PRIMA di collegare la nuova (regola di Supabase). Da quel
// momento la vecchia non vale più, quindi si chiede un sì.
// ─────────────────────────────────────────────────────────────────────────
export function EnrollTotp({ removesOldFirst }: { removesOldFirst: boolean }) {
  const [step, setStep] = React.useState<Step>({
    kind: removesOldFirst ? "confirm" : "loading",
  })
  // Solo il valore all'apertura: dopo il primo passo la pagina si aggiorna
  const [autoStart] = React.useState(!removesOldFirst)
  const [code, setCode] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [saved, setSaved] = React.useState(false)
  const [copied, setCopied] = React.useState(false)
  // La risposta si è persa: l'app può essere già collegata, ma i codici di
  // recupero viaggiavano in quella risposta e non si possono rileggere
  const [lost, setLost] = React.useState(false)

  React.useEffect(() => {
    if (!autoStart) return
    let cancelled = false
    void callAction(() => startSecondFactorEnrollment({ removeOldApp: false })).then((result) => {
      if (cancelled) return
      setStep(stepAfterStart(result))
    })
    return () => {
      cancelled = true
    }
  }, [autoStart])

  async function onRemoveOldApp() {
    setStep({ kind: "loading" })
    const result = await callAction(() => startSecondFactorEnrollment({ removeOldApp: true }))
    setStep(stepAfterStart(result))
  }

  async function onVerify(e: React.FormEvent) {
    e.preventDefault()
    if (step.kind !== "scan") return
    setBusy(true)
    setLost(false)
    try {
      const result = await callAction(() =>
        completeSecondFactorEnrollment({
          factorId: step.factorId,
          code,
          touchMac: touchMacHint(),
        }),
      )
      if (result.ok && result.data) {
        setStep({ kind: "codes", recoveryCodes: result.data.recoveryCodes })
      } else {
        toast.error(result.ok ? "Riprova" : result.error)
        setLost(isConnectionFailure(result))
        setCode("")
      }
    } finally {
      setBusy(false)
    }
  }

  async function copyCodes(codes: string[]) {
    try {
      await navigator.clipboard.writeText(codes.join("\n"))
      setCopied(true)
      toast.success("Codici copiati")
    } catch {
      toast.error("Copia non riuscita: scrivili a mano")
    }
  }

  if (step.kind === "confirm") {
    return (
      <div className="space-y-4 text-sm">
        <p>
          Questo accesso è con un codice di recupero. Per collegare un&apos;altra app bisogna prima
          scollegare quella di adesso: <strong>da quel momento i suoi numeri non valgono più</strong>.
        </p>
        <p className="text-muted-foreground">
          Tieni pronto l&apos;iPad: ci vogliono due minuti. Se ti interrompi a metà, rientri con un
          altro dei codici di recupero che hai già.
        </p>
        <Button type="button" className="w-full min-h-11" onClick={onRemoveOldApp}>
          Scollega l&apos;app di prima e continua
        </Button>
        <Button asChild variant="outline" className="w-full min-h-11">
          <Link href="/admin/settings">Annulla</Link>
        </Button>
      </div>
    )
  }

  if (step.kind === "loading") {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Preparo il codice da inquadrare…
      </p>
    )
  }

  if (step.kind === "failed") {
    return (
      <div className="space-y-3 text-sm">
        <p className="text-destructive">{step.message}</p>
        <Button asChild variant="outline" className="min-h-11">
          <Link href="/verifica-2fa">Torna indietro</Link>
        </Button>
      </div>
    )
  }

  if (step.kind === "scan") {
    return (
      <form onSubmit={onVerify} className="space-y-5" noValidate>
        <ol className="list-decimal space-y-2 pl-5 text-sm">
          <li>
            Apri l&apos;app <strong>Password</strong> sull&apos;iPad, scegli l&apos;account del
            portale (o creane uno nuovo) e tocca <strong>Imposta codice di verifica</strong>.
          </li>
          <li>Inquadra questo codice con la fotocamera.</li>
          <li>Scrivi qui sotto i <strong>sei numeri</strong> che compaiono.</li>
        </ol>

        <div className="flex justify-center rounded-md border bg-white p-3">
          {/* Il QR arriva da Supabase come immagine SVG: nessun dato esce da qui */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={step.qrCode} alt="Codice da inquadrare con l'app Password" className="h-48 w-48" />
        </div>

        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">La fotocamera non legge il codice?</summary>
          <p className="mt-2">
            Nell&apos;app scegli «Inserisci codice manualmente» e scrivi questa chiave:
          </p>
          <code className="mt-1 block break-all rounded bg-muted px-2 py-1 font-mono text-sm text-foreground">
            {step.secret}
          </code>
        </details>

        <div className="space-y-2">
          <Label htmlFor="totp">I sei numeri dell&apos;app</Label>
          <Input
            id="totp"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            className="min-h-11 text-center font-mono text-lg tracking-[0.4em]"
            placeholder="000000"
            disabled={busy}
            required
          />
        </div>

        {lost ? (
          <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
            La connessione è caduta mentre collegavamo l&apos;app. Ricarica la pagina: se ti chiede
            già i sei numeri, l&apos;app è collegata ma non hai visto i codici di recupero. Entra e
            ricollegala da Impostazioni: ne riceverai otto nuovi.
          </p>
        ) : null}

        <Button type="submit" className="w-full min-h-11" disabled={busy || code.length !== 6}>
          {busy ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Controllo…
            </>
          ) : (
            "Collega l'app"
          )}
        </Button>
      </form>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-sm font-medium text-status-ok">
        <Check className="h-4 w-4" /> App collegata. Ultima cosa: i codici di recupero.
      </div>
      <p className="text-sm text-muted-foreground">
        Se un giorno l&apos;iPad non c&apos;è, uno di questi codici ti fa entrare al posto dei sei
        numeri. <strong>Ogni codice vale una volta sola.</strong> Salvali nell&apos;app Password
        (nelle note dell&apos;account) o scrivili su un foglio che tieni in un posto sicuro: qui
        non compariranno più.
      </p>
      <ul className="grid grid-cols-2 gap-2 rounded-md border bg-muted/30 p-3 font-mono text-sm">
        {step.recoveryCodes.map((c) => (
          <li key={c} className="text-center tracking-wider">
            {c}
          </li>
        ))}
      </ul>
      <Button
        type="button"
        variant="outline"
        className="w-full min-h-11"
        onClick={() => copyCodes(step.recoveryCodes)}
      >
        {copied ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
        Copia i codici
      </Button>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
        <input
          type="checkbox"
          className="h-5 w-5"
          checked={saved}
          onChange={(e) => setSaved(e.target.checked)}
        />
        Ho salvato gli otto codici
      </label>
      {saved ? (
        <Button asChild className="w-full min-h-11">
          <Link href="/admin/dashboard">Vai alla dashboard</Link>
        </Button>
      ) : (
        <Button type="button" className="w-full min-h-11" disabled>
          Vai alla dashboard
        </Button>
      )}
    </div>
  )
}
