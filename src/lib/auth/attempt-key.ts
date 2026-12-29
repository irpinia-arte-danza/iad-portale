import "server-only"

import { createClient } from "@/lib/supabase/server"

import { attemptEmail, clientIp, type AttemptKey } from "./login-attempts"

// La chiave dei tentativi per chi ha già una sessione (codici del secondo
// fattore): stessi contatori del login, stesso blocco
export async function sessionAttemptKey(): Promise<AttemptKey | null> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user?.email) return null
  return { kind: "LOGIN", email: attemptEmail(user.email), ip: await clientIp() }
}
