import { redirect } from "next/navigation"

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { PrivacyLink } from "@/components/privacy-link"
import { Button } from "@/components/ui/button"
import { adminSecondFactor, pendingRecoveryNotice } from "@/lib/auth/mfa"
import { AFTER_PASSWORD, afterSecondFactorPath, MFA_ENROLL_PATH } from "@/lib/auth/mfa-gate"
import { requireAdminFirstFactor } from "@/lib/auth/require-admin"
import { createClient } from "@/lib/supabase/server"

import { continueAfterRecoveryNotice } from "./actions"
import { VerifyTotpForm } from "./_components/verify-totp-form"

export const dynamic = "force-dynamic"

type PageProps = { searchParams: Promise<{ dopo?: string }> }

function RecoveryNotice({
  remaining,
  forPassword,
}: {
  remaining: number
  forPassword: boolean
}) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background p-4">
      <div className="w-full max-w-sm">
        <Card>
          <CardHeader>
            <CardTitle className="text-xl">Codice di recupero accettato</CardTitle>
            <CardDescription>
              <strong className="text-foreground">Ti restano {remaining} codici</strong>
              {remaining <= 2
                ? ". Appena puoi, da Impostazioni › Admin, «Collega di nuovo l'app» per averne otto nuovi."
                : ". Quando li finisci, da Impostazioni › Admin puoi collegare di nuovo l'app e averne otto nuovi."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form action={continueAfterRecoveryNotice}>
              {forPassword ? <input type="hidden" name="dopo" value={AFTER_PASSWORD} /> : null}
              <Button type="submit" className="w-full min-h-11">
                {forPassword ? "Scegli la password nuova" : "Continua"}
              </Button>
            </form>
          </CardContent>
        </Card>
        <footer className="mt-2 text-center">
          <PrivacyLink />
        </footer>
      </div>
    </main>
  )
}

// Il secondo passaggio del login di un admin. Chi ha già passato il secondo
// fattore prosegue; chi non ha ancora un'app va a collegarla. Con
// ?dopo=password (da «Password dimenticata») poi si va a /imposta-password.
export default async function VerifySecondFactorPage({ searchParams }: PageProps) {
  const { userId } = await requireAdminFirstFactor({ passwordMayBeMissing: true })
  const { dopo } = await searchParams
  const forPassword = dopo === AFTER_PASSWORD

  const secondFactor = await adminSecondFactor(await createClient(), userId)
  if (secondFactor.passed) {
    // Appena entrati con un codice di recupero: prima l'avviso, poi avanti
    const remaining = secondFactor.recoveryPass ? await pendingRecoveryNotice() : null
    if (remaining === null) redirect(afterSecondFactorPath(dopo))
    return <RecoveryNotice remaining={remaining} forPassword={forPassword} />
  }
  if (!secondFactor.due) redirect(MFA_ENROLL_PATH)

  const hasApp = secondFactor.factor !== null

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background p-4">
      <div className="w-full max-w-sm">
        <Card>
          <CardHeader>
            <CardTitle className="text-xl">Ancora un passaggio</CardTitle>
            <CardDescription>
              {hasApp
                ? "Apri l'app Password sull'iPad e scrivi qui i sei numeri che compaiono accanto all'account del portale."
                : "L'app non è più collegata al tuo account: scrivi uno dei codici di recupero, poi potrai collegarla di nuovo."}
              {forPassword ? " Subito dopo scegli la password nuova." : null}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <VerifyTotpForm
              recoveryCodesLeft={secondFactor.recoveryCodesLeft}
              hasApp={hasApp}
              forPassword={forPassword}
            />
          </CardContent>
        </Card>
        <footer className="mt-2 text-center">
          <PrivacyLink />
        </footer>
      </div>
    </main>
  )
}
