"use server"

import { z } from "zod"

import { redirect } from "next/navigation"

import { recordAdminFailure, recordAdminSuccess } from "@/lib/auth/admin-logins"
import { sessionAttemptKey } from "@/lib/auth/attempt-key"
import {
  attemptsBlockedUntil,
  recordLoginAttempt,
  TOO_MANY_ATTEMPTS_MESSAGE,
} from "@/lib/auth/login-attempts"
import {
  clearRecoveryNotice,
  getSessionLevel,
  issueRecoveryPass,
  verifiedTotpFactor,
  verifyTotpCode,
} from "@/lib/auth/mfa"
import {
  AFTER_PASSWORD,
  afterSecondFactorPath,
  MFA_ENROLL_PATH,
  MFA_VERIFY_FOR_PASSWORD_PATH,
  MFA_VERIFY_PATH,
} from "@/lib/auth/mfa-gate"
import { consumeRecoveryCode } from "@/lib/auth/recovery-codes"
import { requireAdminFirstFactor } from "@/lib/auth/require-admin"
import { GENERIC_ERROR_MESSAGE } from "@/lib/errors"
import type { ActionResult } from "@/lib/schemas/common"
import { createClient } from "@/lib/supabase/server"

// ─────────────────────────────────────────────────────────────────────────
// Il secondo passaggio del login di un admin: i sei numeri dell'app, oppure
// un codice di recupero. Un codice sbagliato conta come tentativo di login
// (stessa tabella e stesso blocco di 15 minuti dopo 5).
// ─────────────────────────────────────────────────────────────────────────

// Dove andare dopo: alla dashboard, o a scegliere la password nuova
const afterSchema = z.literal(AFTER_PASSWORD).optional()

const totpSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, { message: "Scrivi i sei numeri che compaiono nell'app" }),
  touchMac: z.boolean().optional(),
  after: afterSchema,
})

const recoverySchema = z.object({
  code: z.string().trim().min(8, { message: "Scrivi un codice di recupero" }).max(20),
  touchMac: z.boolean().optional(),
  after: afterSchema,
})

const WRONG_CODE = "Il codice non corrisponde. Aspetta che nell'app compaia il prossimo e riprova."
const WRONG_RECOVERY_CODE = "Questo codice di recupero non vale: controlla di averlo copiato bene, o che non sia già stato usato."

export type SecondFactorResult = ActionResult<{ next: string }>

export async function verifySecondFactor(
  values: z.infer<typeof totpSchema>,
): Promise<SecondFactorResult> {
  const { userId } = await requireAdminFirstFactor({ passwordMayBeMissing: true })
  const parsed = totpSchema.safeParse(values)
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Codice non valido" }
  }
  const hint = { touchMac: parsed.data.touchMac === true }

  const key = await sessionAttemptKey()
  if (!key) return { ok: false, error: GENERIC_ERROR_MESSAGE }
  if (await attemptsBlockedUntil(key)) {
    await recordAdminFailure(userId, "BLOCKED", hint)
    return { ok: false, error: TOO_MANY_ATTEMPTS_MESSAGE }
  }

  const supabase = await createClient()
  const factor = await verifiedTotpFactor(supabase)
  if (!factor) return { ok: true, data: { next: MFA_ENROLL_PATH } }

  const outcome = await verifyTotpCode(supabase, factor.id, parsed.data.code)
  if (outcome === "wrong-code") {
    await recordLoginAttempt(key, false)
    await recordAdminFailure(userId, "WRONG_MFA", hint)
    return { ok: false, error: WRONG_CODE }
  }
  if (outcome === "error") return { ok: false, error: GENERIC_ERROR_MESSAGE }

  await recordLoginAttempt(key, true)
  // Accesso completo: riga «riuscito», cookie del dispositivo, eventuale avviso
  const level = await getSessionLevel()
  await recordAdminSuccess({ userId, sessionId: level.sessionId, hint })
  return { ok: true, data: { next: afterSecondFactorPath(parsed.data.after) } }
}

export async function redeemRecoveryCode(
  values: z.infer<typeof recoverySchema>,
): Promise<SecondFactorResult> {
  const { userId } = await requireAdminFirstFactor({ passwordMayBeMissing: true })
  const parsed = recoverySchema.safeParse(values)
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Codice non valido" }
  }

  const hint = { touchMac: parsed.data.touchMac === true }
  const key = await sessionAttemptKey()
  if (!key) return { ok: false, error: GENERIC_ERROR_MESSAGE }
  if (await attemptsBlockedUntil(key)) {
    await recordAdminFailure(userId, "BLOCKED", hint)
    return { ok: false, error: TOO_MANY_ATTEMPTS_MESSAGE }
  }

  // Il lasciapassare è legato alla sessione: senza il suo id (non dovrebbe
  // mai mancare in un JWT di Supabase) non si può emettere
  const level = await getSessionLevel()
  if (!level.sessionId) return { ok: false, error: GENERIC_ERROR_MESSAGE }

  const result = await consumeRecoveryCode(userId, parsed.data.code)
  if (!result.ok) {
    await recordLoginAttempt(key, false)
    await recordAdminFailure(userId, "WRONG_MFA", hint)
    return { ok: false, error: WRONG_RECOVERY_CODE }
  }

  await recordLoginAttempt(key, true)
  await issueRecoveryPass(userId, level.sessionId, result.remaining)
  await recordAdminSuccess({ userId, sessionId: level.sessionId, hint })
  // La pagina, ricaricata, mostra «Ti restano n codici» e il tasto Continua
  return {
    ok: true,
    data: {
      next: parsed.data.after === AFTER_PASSWORD ? MFA_VERIFY_FOR_PASSWORD_PATH : MFA_VERIFY_PATH,
    },
  }
}

// «Continua» dopo l'avviso dei codici rimasti
export async function continueAfterRecoveryNotice(formData: FormData): Promise<void> {
  await requireAdminFirstFactor({ passwordMayBeMissing: true })
  await clearRecoveryNotice()
  redirect(afterSecondFactorPath(formData.get("dopo")))
}
