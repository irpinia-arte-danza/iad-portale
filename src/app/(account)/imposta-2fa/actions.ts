"use server"

import { z } from "zod"

import { logAudit } from "@/lib/audit/log-audit"
import {
  notifySecondFactorEnrolled,
  recordAdminFailure,
  recordAdminSuccess,
} from "@/lib/auth/admin-logins"
import { sessionAttemptKey } from "@/lib/auth/attempt-key"
import {
  attemptsBlockedUntil,
  recordLoginAttempt,
  TOO_MANY_ATTEMPTS_MESSAGE,
} from "@/lib/auth/login-attempts"
import {
  adminRemoveAllFactors,
  adminRemoveOtherFactors,
  adminSecondFactor,
  beginTotpEnrollment,
  verifyTotpCode,
  type EnrollmentStart,
} from "@/lib/auth/mfa"
import { issueRecoveryCodes } from "@/lib/auth/recovery-codes"
import { requireAdminFirstFactor } from "@/lib/auth/require-admin"
import { GENERIC_ERROR_MESSAGE } from "@/lib/errors"
import { logError } from "@/lib/logging/log-error"
import type { ActionResult } from "@/lib/schemas/common"
import { createClient } from "@/lib/supabase/server"

// ─────────────────────────────────────────────────────────────────────────
// Iscrizione al secondo fattore. Solo admin (primo fattore superato).
//
// Chi ha già un fattore verificato può sostituirlo solo con una sessione
// aal2 o con il lasciapassare di un codice di recupero: altrimenti chiunque
// abbia la sola password potrebbe mettere il proprio telefono al posto
// dell'iPad di Giuseppina. Con il codice di recupero la sessione resta aal1
// e Supabase non collega una seconda app: la vecchia si toglie prima, con la
// service role, e solo dopo un sì esplicito (da quel momento non vale più).
// ─────────────────────────────────────────────────────────────────────────

const codeSchema = z.object({
  factorId: z.string().min(1),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, { message: "Scrivi i sei numeri che compaiono nell'app" }),
  touchMac: z.boolean().optional(),
})

const startSchema = z.object({ removeOldApp: z.boolean() })

const NEEDS_SECOND_FACTOR =
  "Per collegare un'altra app serve il codice di quella attuale, o un codice di recupero: esci e rientra."

export async function startSecondFactorEnrollment(
  values: z.infer<typeof startSchema>,
): Promise<ActionResult<EnrollmentStart>> {
  const { userId } = await requireAdminFirstFactor()
  const parsed = startSchema.safeParse(values)
  if (!parsed.success) return { ok: false, error: GENERIC_ERROR_MESSAGE }

  const supabase = await createClient()
  const secondFactor = await adminSecondFactor(supabase, userId)
  if (secondFactor.due) return { ok: false, error: NEEDS_SECOND_FACTOR }

  if (secondFactor.factor && secondFactor.aal !== "aal2") {
    if (!parsed.data.removeOldApp) {
      return { ok: false, error: "Prima va scollegata l'app di prima: ricarica la pagina." }
    }
    try {
      const removed = await adminRemoveAllFactors(userId)
      await logAudit({
        userId,
        action: "MFA_RESET",
        entityType: "User",
        entityId: userId,
        changes: { factorsRemoved: removed, by: "RECOVERY_CODE" },
      })
    } catch (error) {
      logError("[mfa] old factor removal failed", error, { userId })
      return { ok: false, error: GENERIC_ERROR_MESSAGE }
    }
  }

  const start = await beginTotpEnrollment(supabase)
  if (!start) return { ok: false, error: GENERIC_ERROR_MESSAGE }
  return { ok: true, data: start }
}

export async function completeSecondFactorEnrollment(
  values: z.infer<typeof codeSchema>,
): Promise<ActionResult<{ recoveryCodes: string[] }>> {
  const { userId } = await requireAdminFirstFactor()
  const parsed = codeSchema.safeParse(values)
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Codice non valido" }
  }
  const hint = { touchMac: parsed.data.touchMac === true }

  const supabase = await createClient()
  const secondFactor = await adminSecondFactor(supabase, userId)
  if (secondFactor.due) return { ok: false, error: NEEDS_SECOND_FACTOR }

  // Un codice sbagliato conta come al login: stessi contatori, stesso blocco
  const key = await sessionAttemptKey()
  if (!key) return { ok: false, error: GENERIC_ERROR_MESSAGE }
  if (await attemptsBlockedUntil(key)) {
    await recordAdminFailure(userId, "BLOCKED", hint)
    return { ok: false, error: TOO_MANY_ATTEMPTS_MESSAGE }
  }

  const outcome = await verifyTotpCode(supabase, parsed.data.factorId, parsed.data.code)
  if (outcome === "wrong-code") {
    await recordLoginAttempt(key, false)
    await recordAdminFailure(userId, "WRONG_MFA", hint)
    return {
      ok: false,
      error: "Il codice non corrisponde. Aspetta che nell'app compaia il prossimo e riprova.",
    }
  }
  if (outcome === "error") return { ok: false, error: GENERIC_ERROR_MESSAGE }

  // Il fattore nuovo è verificato e la sessione è aal2: via quelli vecchi,
  // nuovi codici di recupero (i vecchi non devono aprire il fattore nuovo)
  const removed = await adminRemoveOtherFactors(userId, parsed.data.factorId)
  const recoveryCodes = await issueRecoveryCodes(userId)
  // Con un codice di recupero l'app vecchia è già andata via all'inizio
  const replaced = removed > 0 || secondFactor.factor !== null || secondFactor.recoveryPass

  await logAudit({
    userId,
    action: "MFA_ENROLL",
    entityType: "User",
    entityId: userId,
    changes: { replacedFactors: removed, recoveryCodes: recoveryCodes.length },
  })
  // Riga negli Accessi e avviso a tutti gli admin
  await recordLoginAttempt(key, true)
  await recordAdminSuccess({ userId, sessionId: secondFactor.sessionId, hint })
  await notifySecondFactorEnrolled({ userId, replaced, hint })

  return { ok: true, data: { recoveryCodes } }
}
