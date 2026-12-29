import { redirect } from "next/navigation"
import { UserRole } from "@prisma/client"

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { PrivacyLink } from "@/components/privacy-link"
import { NO_ACCESS_ROUTE } from "@/lib/auth/account-state"
import { getCurrentAccount } from "@/lib/auth/current-account"
import { adminSecondFactor } from "@/lib/auth/mfa"
import { MFA_VERIFY_FOR_PASSWORD_PATH } from "@/lib/auth/mfa-gate"
import { createClient } from "@/lib/supabase/server"

import { currentPasswordRequired } from "./actions"
import { SetPasswordForm } from "./_components/set-password-form"

type PageProps = {
  searchParams: Promise<{ tipo?: string }>
}

const AREA_LABELS: Record<UserRole, string> = {
  PARENT: "all'area genitori",
  TEACHER: "all'area insegnanti",
  ADMIN: "al portale",
  // Allieva che accede per sé: l'area è la stessa dei genitori, ma darle
  // della genitrice sarebbe sbagliato
  ATHLETE: "nella tua area riservata",
  CARD_MANAGER: "all'area del tesseramento ENDAS",
}

export default async function SetPasswordPage({ searchParams }: PageProps) {
  const account = await getCurrentAccount()
  if (account.state === "anonymous") redirect("/login")
  if (account.state === "blocked") redirect(NO_ACCESS_ROUTE)

  // Il secondo fattore di un admin si chiede prima del modulo: chiederlo dopo
  // il salvataggio voleva dire perdere la password appena scritta
  if (account.role === UserRole.ADMIN) {
    const secondFactor = await adminSecondFactor(await createClient(), account.userId)
    if (secondFactor.due) redirect(MFA_VERIFY_FOR_PASSWORD_PATH)
  }

  const { tipo } = await searchParams
  const isWelcome = tipo === "benvenuto"
  // Senza un link appena aperto il modulo chiede anche la password attuale,
  // tranne a chi una password non l'ha mai scelta
  const requireCurrentPassword = await currentPasswordRequired()

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background p-4">
      <div className="w-full max-w-sm">
        <Card>
          <CardHeader>
            <CardTitle className="text-xl">
              {isWelcome ? "Scegli la tua password" : "Imposta una nuova password"}
            </CardTitle>
            <CardDescription>
              {isWelcome
                ? `Ti diamo il benvenuto ${AREA_LABELS[account.role]}. Scegli la password che userai per i prossimi accessi.`
                : "Scegli una nuova password per il tuo accesso."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <SetPasswordForm requireCurrentPassword={requireCurrentPassword} />
          </CardContent>
        </Card>
        <footer className="mt-2 text-center">
          <PrivacyLink />
        </footer>
      </div>
    </main>
  )
}
