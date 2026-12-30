"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { after } from "next/server"

import { AuditAction, Prisma, ReceiptCategory } from "@prisma/client"

import { forgetKnownDevice } from "@/lib/auth/admin-logins"
import { findAuthUserByEmail } from "@/lib/auth/auth-users"
import {
  currentPasswordIsValid,
  PASSWORD_CHANGED_LOGIN_PATH,
  saveOwnPassword,
} from "@/lib/auth/change-own-password"
import { adminResetSecondFactor, adminSecondFactor } from "@/lib/auth/mfa"
import { SESSION_EXPIRED_MESSAGE } from "@/lib/auth/password-policy"
import { sendSecurityNotice } from "@/lib/auth/security-notice-email"
import { requireAdmin } from "@/lib/auth/require-admin"
import { sendCardManagerInviteCore } from "@/lib/auth/access-emails"
import { logAudit } from "@/lib/audit/log-audit"
import { uuidSchema } from "@/lib/schemas/common"
import { prisma } from "@/lib/prisma"
import { todayInRome } from "@/lib/receipts/numbering"
import { formatReceiptNumber } from "@/lib/receipts/numbering-config"
import {
  makeNumberingContext,
  peekNextSequence,
  periodReceiptWhere,
  resolveAcademicYearAt,
} from "@/lib/receipts/numbering-context"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin-client"
import { discardUnsavedFile } from "@/lib/supabase/remove-files"
import {
  BRAND_BUCKET,
  uploadBrandAsset,
  deleteBrandAssetByUrl,
  type BrandLogoSlot,
} from "@/lib/supabase/storage-brand"
import type { ActionResult } from "@/lib/schemas/common"
import {
  adminInviteSchema,
  cardManagerInviteSchema,
  associationSchema,
  brandSchema,
  accountPasswordSchema,
  profileSchema,
  ricevuteSchema,
  type AdminInviteValues,
  type CardManagerInviteValues,
  type AssociationValues,
  type BrandValues,
  type AccountPasswordValues,
  type ProfileValues,
  type RicevuteValues,
} from "@/lib/schemas/admin-settings"
import { normalizeIban } from "@/lib/schemas/fiscal-validators"

import { diffChanges, logSettingsChange } from "./audit-helpers"
import { logError } from "@/lib/logging/log-error"
import { GENERIC_ERROR_MESSAGE, userFacingMessage } from "@/lib/errors"

const SETTINGS_PATH = "/admin/settings"

function cleanEmpty<T extends Record<string, unknown>>(data: T): T {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(data)) {
    out[k] = typeof v === "string" && v === "" ? null : v
  }
  return out as T
}

// ============================================================================
// Associazione
// ============================================================================
export async function updateAssociation(
  values: AssociationValues,
): Promise<ActionResult> {
  const { userId } = await requireAdmin()

  const parsed = associationSchema.safeParse(values)
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Dati non validi",
    }
  }

  try {
    const before = await prisma.brandSettings.findUniqueOrThrow({
      where: { id: 1 },
    })

    // asdAddress legacy: compose da parti decomposte, null se tutte vuote
    const addressParts = [
      parsed.data.addressStreet,
      parsed.data.addressZip,
      parsed.data.addressCity,
      parsed.data.addressProvince
        ? `(${parsed.data.addressProvince})`
        : null,
    ].filter((s): s is string => !!s && s.length > 0)

    const data: Prisma.BrandSettingsUpdateInput = cleanEmpty({
      ...parsed.data,
      asdIban: parsed.data.asdIban ? normalizeIban(parsed.data.asdIban) : "",
      asdAddress: addressParts.length > 0 ? addressParts.join(" - ") : null,
    })

    // gymAddress: null se stessa sede legale
    if (parsed.data.gymSameAsLegal) {
      data.gymAddress = null
    }

    await prisma.brandSettings.update({
      where: { id: 1 },
      data,
    })

    await logSettingsChange({
      userId,
      action: "UPDATE_ASSOCIATION",
      entityType: "BrandSettings",
      entityId: "1",
      changes: diffChanges(
        before as unknown as Record<string, unknown>,
        data as Record<string, unknown>,
      ),
    })

    revalidatePath(SETTINGS_PATH)
    return { ok: true }
  } catch (error) {
    logError("[settings] updateAssociation failed", error)
    return { ok: false, error: "Errore aggiornamento dati associazione" }
  }
}

// ============================================================================
// Brand
// ============================================================================
export async function updateBrand(
  values: BrandValues,
): Promise<ActionResult> {
  const { userId } = await requireAdmin()

  const parsed = brandSchema.safeParse(values)
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Dati non validi",
    }
  }

  try {
    const before = await prisma.brandSettings.findUniqueOrThrow({
      where: { id: 1 },
    })

    await prisma.brandSettings.update({
      where: { id: 1 },
      data: parsed.data,
    })

    await logSettingsChange({
      userId,
      action: "UPDATE_BRAND",
      entityType: "BrandSettings",
      entityId: "1",
      changes: diffChanges(
        before as unknown as Record<string, unknown>,
        parsed.data as Record<string, unknown>,
      ),
    })

    revalidatePath(SETTINGS_PATH)
    return { ok: true }
  } catch (error) {
    logError("[settings] updateBrand failed", error)
    return { ok: false, error: "I colori non sono stati salvati: riprova" }
  }
}

const SLOT_COLUMN: Record<
  BrandLogoSlot,
  "logoUrl" | "logoDarkUrl" | "faviconUrl" | "logoSvgUrl"
> = {
  "logo-light": "logoUrl",
  "logo-dark": "logoDarkUrl",
  favicon: "faviconUrl",
  "logo-svg": "logoSvgUrl",
}

export async function uploadLogo(
  slot: BrandLogoSlot,
  formData: FormData,
): Promise<ActionResult<{ publicUrl: string }>> {
  const { userId } = await requireAdmin()

  const file = formData.get("file")
  if (!(file instanceof File)) {
    return { ok: false, error: "File mancante" }
  }

  try {
    const before = await prisma.brandSettings.findUniqueOrThrow({
      where: { id: 1 },
    })

    const column = SLOT_COLUMN[slot]
    const previousUrl = (before as unknown as Record<string, string | null>)[column]

    // Prima il nuovo (con un nome suo), poi il DB, per ultimo via il vecchio:
    // se un passo fallisce il logo di prima si vede ancora
    const { publicUrl, path } = await uploadBrandAsset(slot, file)

    try {
      await prisma.brandSettings.update({
        where: { id: 1 },
        data: { [column]: publicUrl },
      })
    } catch (error) {
      await discardUnsavedFile(BRAND_BUCKET, path, () =>
        prisma.brandSettings.count({ where: { [column]: publicUrl } }),
      )
      throw error
    }

    if (previousUrl && previousUrl !== publicUrl) {
      await deleteBrandAssetByUrl(previousUrl)
    }

    await logSettingsChange({
      userId,
      action: "LOGO_UPLOAD",
      entityType: "BrandSettings",
      entityId: "1",
      changes: { slot, column, previousUrl, newUrl: publicUrl },
    })

    revalidatePath(SETTINGS_PATH)
    return { ok: true, data: { publicUrl } }
  } catch (error) {
    logError("[settings] uploadLogo failed", error, { slot })
    return { ok: false, error: userFacingMessage(error) }
  }
}

export async function deleteLogo(
  slot: BrandLogoSlot,
): Promise<ActionResult> {
  const { userId } = await requireAdmin()

  try {
    const before = await prisma.brandSettings.findUniqueOrThrow({
      where: { id: 1 },
    })

    const column = SLOT_COLUMN[slot]
    const previousUrl = (before as unknown as Record<string, string | null>)[column]

    await prisma.brandSettings.update({
      where: { id: 1 },
      data: { [column]: null },
    })

    if (previousUrl) {
      await deleteBrandAssetByUrl(previousUrl)
    }

    await logSettingsChange({
      userId,
      action: "LOGO_DELETE",
      entityType: "BrandSettings",
      entityId: "1",
      changes: { slot, column, previousUrl },
    })

    revalidatePath(SETTINGS_PATH)
    return { ok: true }
  } catch (error) {
    logError("[settings] deleteLogo failed", error, { slot })
    return { ok: false, error: GENERIC_ERROR_MESSAGE }
  }
}

// ============================================================================
// Ricevute
// ============================================================================
// Il massimo già emesso non si ricava più leggendo le stringhe: con i
// formati configurabili la forma del numero cambia, mentre la colonna
// sequence resta il progressivo vero.

export async function updateRicevute(
  values: RicevuteValues,
): Promise<ActionResult> {
  const { userId } = await requireAdmin()

  const parsed = ricevuteSchema.safeParse(values)
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Dati non validi",
    }
  }

  try {
    const before = await prisma.receiptSettings.findUniqueOrThrow({
      where: { id: 1 },
    })

    const data = cleanEmpty(parsed.data)

    // Guardie sulla combinazione scelta, valutate con la configurazione
    // NUOVA: meglio un errore adesso che una serie rotta dopo.
    const issueDate = todayInRome()
    const numbering = makeNumberingContext({
      config: {
        prefix: parsed.data.receiptPrefix,
        yearMode: parsed.data.receiptYearMode,
        resetMode: parsed.data.receiptResetMode,
        digits: parsed.data.receiptDigits,
      },
      issueDate,
      academicYear: await resolveAcademicYearAt(prisma, issueDate),
      counter: {
        number: parsed.data.receiptNumber,
        period: before.receiptPeriod,
      },
    })

    const highest = await prisma.receipt.aggregate({
      where: periodReceiptWhere(numbering),
      _max: { sequence: true },
    })
    const maxInPeriod = highest._max.sequence ?? 0

    // Anti-downgrade sul PERIODO corrente, non sul massimo assoluto:
    // altrimenti impedirebbe il riavvio annuale
    if (parsed.data.receiptNumber < maxInPeriod) {
      return {
        ok: false,
        error:
          `Impossibile abbassare il contatore sotto ${maxInPeriod}: nel periodo ` +
          "corrente ci sono già ricevute con quel numero.",
      }
    }

    const nextNumber = formatReceiptNumber({
      config: numbering.config,
      issueDate,
      academicYearLabel: numbering.academicYearLabel,
      sequence: await peekNextSequence(numbering),
      category: ReceiptCategory.REGULAR,
    })
    const clash = await prisma.receipt.findUnique({
      where: { receiptNumber: nextNumber },
      select: { id: true },
    })
    if (clash) {
      return {
        ok: false,
        error:
          `Con queste impostazioni la prossima ricevuta sarebbe ${nextNumber}, ` +
          "che risulta già emessa. Cambia prefisso, formato o contatore.",
      }
    }

    await prisma.receiptSettings.update({
      where: { id: 1 },
      data: { ...data, updatedBy: userId },
    })

    await logSettingsChange({
      userId,
      action: "UPDATE_RICEVUTE",
      entityType: "ReceiptSettings",
      entityId: "1",
      changes: diffChanges(
        before as unknown as Record<string, unknown>,
        data as Record<string, unknown>,
      ),
    })

    if (before.receiptNumber !== parsed.data.receiptNumber) {
      await logSettingsChange({
        userId,
        action: AuditAction.RECEIPT_COUNTER_UPDATE,
        entityType: "ReceiptSettings",
        entityId: "1",
        changes: {
          old: before.receiptNumber,
          new: parsed.data.receiptNumber,
          prefix: parsed.data.receiptPrefix,
        },
      })
    }

    revalidatePath(SETTINGS_PATH)
    return { ok: true }
  } catch (error) {
    logError("[settings] updateRicevute failed", error)
    return { ok: false, error: "Errore aggiornamento numerazione ricevute" }
  }
}

// ============================================================================
// Profile (account)
// ============================================================================
const EMAIL_IN_USE_MESSAGE =
  "Questa email è già usata da un altro account: scegline un'altra. Il profilo non è stato modificato."

// Cambia l'email di accesso in Supabase. null = fatto, altrimenti il messaggio.
async function updateLoginEmail(userId: string, email: string): Promise<string | null> {
  const { error } = await createAdminClient().auth.admin.updateUserById(userId, { email })
  if (!error) return null
  logError("[settings] login email update failed", { name: "AuthError", code: error.code })
  if (error.code === "email_exists") return EMAIL_IN_USE_MESSAGE
  return "Non è stato possibile cambiare l'email di accesso: il profilo non è stato modificato. Riprova."
}

export async function updateProfile(
  values: ProfileValues,
): Promise<ActionResult> {
  const { userId } = await requireAdmin()

  const parsed = profileSchema.safeParse(values)
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Dati non validi",
    }
  }

  try {
    const before = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        themePreference: true,
        localePreference: true,
      },
    })

    // Supabase confronta e salva le email in minuscolo: qui uguale
    const email = parsed.data.email.trim().toLowerCase()
    const data = { ...cleanEmpty(parsed.data), email }

    // L'email con cui si entra sta in Supabase: si cambia lì per prima, e se
    // non riesce non si salva niente. I doppioni si cercano prima di
    // chiamarlo: l'API admin risponde con un errore generico, senza motivo.
    const emailChanged = email !== before.email.toLowerCase()
    if (emailChanged) {
      const [otherUser, otherLogin] = await Promise.all([
        prisma.user.findFirst({
          where: { email: { equals: email, mode: "insensitive" }, NOT: { id: userId } },
          select: { id: true },
        }),
        findAuthUserByEmail(email),
      ])
      if (otherUser || (otherLogin && otherLogin.id !== userId)) {
        return { ok: false, error: EMAIL_IN_USE_MESSAGE }
      }
      const failure = await updateLoginEmail(userId, email)
      if (failure) return { ok: false, error: failure }
    }

    try {
      await prisma.user.update({ where: { id: userId }, data })
    } catch (error) {
      // Le due email devono restare uguali: si rimette quella di prima
      if (emailChanged && (await updateLoginEmail(userId, before.email))) {
        logError("[settings] login email not restored", error, { userId })
      }
      throw error
    }

    await logSettingsChange({
      userId,
      action: "UPDATE_PROFILE",
      entityType: "User",
      entityId: userId,
      changes: diffChanges(
        before as unknown as Record<string, unknown>,
        data as Record<string, unknown>,
      ),
    })

    revalidatePath(SETTINGS_PATH)
    return { ok: true }
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return { ok: false, error: EMAIL_IN_USE_MESSAGE }
    }
    logError("[settings] updateProfile failed", error)
    return { ok: false, error: "Errore aggiornamento profilo" }
  }
}

export async function changePassword(
  values: AccountPasswordValues,
): Promise<ActionResult> {
  const { userId } = await requireAdmin()

  const parsed = accountPasswordSchema.safeParse(values)
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Password non valida",
    }
  }

  let sessionClosed = false
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user?.email) return { ok: false, error: SESSION_EXPIRED_MESSAGE }
    if (!(await currentPasswordIsValid(user.email, parsed.data.currentPassword))) {
      return { ok: false, error: "La password attuale non è corretta." }
    }

    const saved = await saveOwnPassword({
      supabase,
      user,
      newPassword: parsed.data.newPassword,
      secondFactor: await adminSecondFactor(supabase, userId),
    })
    if (!saved.ok) return saved
    sessionClosed = saved.sessionClosed
  } catch (error) {
    logError("[settings] changePassword failed", error)
    return { ok: false, error: "Errore cambio password" }
  }

  // Fuori dal try: redirect lancia. Succede a chi era entrato con un codice
  // di recupero (vedi change-own-password.ts)
  if (sessionClosed) redirect(PASSWORD_CHANGED_LOGIN_PATH)
  return { ok: true }
}

// ============================================================================
// Admin invite (magic link via Supabase service role)
// ============================================================================
export async function inviteAdmin(
  values: AdminInviteValues,
): Promise<ActionResult<{ email: string }>> {
  const { userId } = await requireAdmin()

  const parsed = adminInviteSchema.safeParse(values)
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Dati non validi",
    }
  }

  const { email, firstName, lastName } = parsed.data
  const cleanFirst = (firstName ?? "").trim() || null
  const cleanLast = (lastName ?? "").trim() || null

  try {
    const existing = await prisma.user.findUnique({
      where: { email },
      select: { id: true, role: true, deletedAt: true },
    })
    if (existing && existing.deletedAt === null && existing.role === "ADMIN") {
      return { ok: false, error: "Utente già amministratore" }
    }

    const admin = createAdminClient()
    const redirectTo = `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/login`

    const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
      redirectTo,
    })
    if (error || !data?.user) {
      return { ok: false, error: error?.message ?? "Invite fallito" }
    }

    await prisma.user.upsert({
      where: { id: data.user.id },
      update: {
        email,
        role: "ADMIN",
        firstName: cleanFirst,
        lastName: cleanLast,
        isActive: true,
        deletedAt: null,
      },
      create: {
        id: data.user.id,
        email,
        role: "ADMIN",
        firstName: cleanFirst,
        lastName: cleanLast,
        isActive: true,
      },
    })

    await logSettingsChange({
      userId,
      action: "INVITE_ADMIN",
      entityType: "User",
      entityId: data.user.id,
      changes: { email, firstName: cleanFirst, lastName: cleanLast },
    })

    revalidatePath(SETTINGS_PATH)
    return { ok: true, data: { email } }
  } catch (error) {
    logError("[settings] inviteAdmin failed", error)
    return { ok: false, error: userFacingMessage(error) }
  }
}

// ============================================================================
// Secondo fattore: azzeramento per l'ALTRO admin (iPad perso, app cambiata)
// ============================================================================
export async function resetAdminSecondFactor(
  targetUserId: string,
): Promise<ActionResult<{ factorsRemoved: number; codesRemoved: number }>> {
  const { userId } = await requireAdmin()

  // Mai per sé stessi: il proprio fattore si sostituisce da /imposta-2fa
  // dopo aver passato il secondo passaggio. Qui si aiuta un collega chiuso
  // fuori, e resta scritto chi lo ha fatto.
  if (targetUserId === userId) {
    return { ok: false, error: "Il tuo secondo fattore lo sostituisci da «Collega di nuovo l'app»" }
  }
  const target = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: { id: true, role: true, deletedAt: true },
  })
  if (!target || target.deletedAt !== null || target.role !== "ADMIN") {
    return { ok: false, error: "Amministratore non trovato" }
  }

  try {
    const result = await adminResetSecondFactor(targetUserId)
    await logSettingsChange({
      userId,
      action: AuditAction.MFA_RESET,
      entityType: "User",
      entityId: targetUserId,
      changes: result,
    })
    // Avviso di sicurezza a entrambi gli admin: chi l'ha fatto, per chi
    const at = new Date()
    after(() => sendSecurityNotice({ kind: "mfa-reset", byUserId: userId, targetUserId, at }))
    revalidatePath("/admin/settings")
    return { ok: true, data: result }
  } catch (error) {
    logError("[settings] resetAdminSecondFactor failed", error, { targetUserId })
    return { ok: false, error: GENERIC_ERROR_MESSAGE }
  }
}

// ============================================================================
// Accessi: «Dimentica» un dispositivo conosciuto (torna nuovo al prossimo login)
// ============================================================================
export async function forgetDevice(deviceRowId: string): Promise<ActionResult> {
  const { userId } = await requireAdmin()
  if (!/^[0-9a-f-]{36}$/i.test(deviceRowId)) return { ok: false, error: "Dispositivo non trovato" }
  try {
    const done = await forgetKnownDevice(userId, deviceRowId)
    if (!done) return { ok: false, error: "Dispositivo non trovato" }
    await logSettingsChange({
      userId,
      action: AuditAction.UPDATE,
      entityType: "AdminDevice",
      entityId: deviceRowId,
      changes: { forgotten: true },
    })
    revalidatePath("/admin/settings")
    return { ok: true }
  } catch (error) {
    logError("[settings] forgetDevice failed", error)
    return { ok: false, error: GENERIC_ERROR_MESSAGE }
  }
}

// ============================================================================
// Referente tessere: invito, reinvio, revoca (Impostazioni › Admin)
// ============================================================================
export async function inviteCardManager(
  values: CardManagerInviteValues,
): Promise<ActionResult<{ email: string; reinvite: boolean }>> {
  const { userId } = await requireAdmin()
  const parsed = cardManagerInviteSchema.safeParse(values)
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dati non validi" }
  }
  const result = await sendCardManagerInviteCore({ ...parsed.data, adminUserId: userId })
  if (!result.ok) return { ok: false, error: result.error }
  revalidatePath("/admin/settings")
  revalidatePath("/admin/tessere")
  return { ok: true, data: { email: parsed.data.email, reinvite: result.reinvite } }
}

export async function resendCardManagerInvite(
  cardManagerId: string,
): Promise<ActionResult<{ email: string }>> {
  const { userId } = await requireAdmin()
  const id = uuidSchema.safeParse(cardManagerId)
  if (!id.success) return { ok: false, error: "Referente non trovato" }
  const user = await prisma.user.findFirst({
    where: { id: id.data, role: "CARD_MANAGER", isActive: true, deletedAt: null },
    select: { email: true, firstName: true, lastName: true },
  })
  if (!user) return { ok: false, error: "Referente non trovato" }
  const result = await sendCardManagerInviteCore({
    email: user.email,
    firstName: user.firstName ?? "",
    lastName: user.lastName ?? "",
    adminUserId: userId,
  })
  if (!result.ok) return { ok: false, error: result.error }
  revalidatePath("/admin/settings")
  return { ok: true, data: { email: user.email } }
}

// La revoca disattiva l'utente: dalla richiesta successiva il proxy lo manda
// fuori (account non attivo). L'account resta, con il suo storico: un nuovo
// invito alla stessa email lo riattiva.
export async function revokeCardManager(cardManagerId: string): Promise<ActionResult> {
  const { userId } = await requireAdmin()
  const id = uuidSchema.safeParse(cardManagerId)
  if (!id.success) return { ok: false, error: "Referente non trovato" }
  try {
    const updated = await prisma.user.updateMany({
      where: { id: id.data, role: "CARD_MANAGER", isActive: true },
      data: { isActive: false },
    })
    if (updated.count === 0) return { ok: false, error: "Referente non trovato" }
    await logAudit({
      userId,
      action: "REVOKE_CARD_MANAGER",
      entityType: "User",
      entityId: id.data,
    })
    revalidatePath("/admin/settings")
    revalidatePath("/admin/tessere")
    return { ok: true }
  } catch (error) {
    logError("[settings] revokeCardManager failed", error)
    return { ok: false, error: GENERIC_ERROR_MESSAGE }
  }
}
