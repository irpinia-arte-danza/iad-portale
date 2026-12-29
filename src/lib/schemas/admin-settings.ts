import { z } from "zod"

import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_POLICY,
  passwordPolicyProblems,
  policyMessage,
} from "@/lib/auth/password-policy"

import {
  emailRequiredSchema,
  nonEmptyStringSchema,
  phoneSchema,
} from "./common"
import {
  hexColorSchema,
  italianIbanSchema,
  italianVatSchema,
  organizationFiscalCodeSchema,
  pecSchema,
  sdiCodeSchema,
} from "./fiscal-validators"

// Telefono ASD: regex permissiva (accetta formati internazionali + locali)
const ASD_PHONE_REGEX = /^[\d\s+\-()]{6,}$/

// ============================================================================
// Tab Associazione
// ============================================================================
export const associationSchema = z
  .object({
    asdName: nonEmptyStringSchema("Denominazione"),
    asdFiscalCode: organizationFiscalCodeSchema,
    asdVatNumber: italianVatSchema,
    asdEmail: emailRequiredSchema,
    asdPec: pecSchema,
    asdPhone: z
      .string()
      .trim()
      .regex(ASD_PHONE_REGEX, { message: "Telefono non valido" })
      .optional()
      .or(z.literal("")),
    asdWebsite: z
      .string()
      .trim()
      .url({ message: "URL non valido (es. https://...)" })
      .optional()
      .or(z.literal("")),
    asdIban: italianIbanSchema,
    bankAccountHolder: z
      .string()
      .trim()
      .max(120, { message: "Intestatario max 120 caratteri" })
      .optional()
      .or(z.literal("")),
    asdSdiCode: sdiCodeSchema,

    // Indirizzo legale (tutti required)
    addressStreet: z
      .string()
      .trim()
      .min(1, { message: "Via e numero civico richiesti" })
      .max(200, { message: "Via max 200 caratteri" }),
    addressZip: z
      .string()
      .trim()
      .regex(/^\d{5}$/, { message: "CAP deve essere 5 cifre" }),
    addressCity: z
      .string()
      .trim()
      .min(1, { message: "Città richiesta" })
      .max(100, { message: "Città max 100 caratteri" }),
    addressProvince: z
      .string()
      .trim()
      .length(2, { message: "Sigla provincia 2 lettere" })
      .transform((s) => s.toUpperCase()),

    gymSameAsLegal: z.boolean(),
    gymAddress: z.string().trim().max(300).optional().or(z.literal("")),
  })
  .refine(
    (d) =>
      d.gymSameAsLegal ||
      (d.gymAddress !== undefined && d.gymAddress.trim().length > 0),
    {
      message: "Indirizzo palestra obbligatorio se diverso dalla sede legale",
      path: ["gymAddress"],
    },
  )

export type AssociationValues = z.infer<typeof associationSchema>

// ============================================================================
// Tab Brand
// ============================================================================
export const brandSchema = z.object({
  primaryColor: hexColorSchema,
  secondaryColor: hexColorSchema,
})

export type BrandValues = z.infer<typeof brandSchema>

// ============================================================================
// Tab Ricevute
// ============================================================================
// L'anno scritto nel numero e quello che fa ripartire il progressivo devono
// essere lo stesso: altrimenti il progressivo torna a 1 mentre l'anno nel
// numero non è cambiato, si arriva a un numero già usato e l'emissione si
// blocca mesi dopo aver salvato.
export function receiptNumberingConflict(values: {
  receiptYearMode: "NONE" | "CALENDAR" | "ACADEMIC"
  receiptResetMode: "NEVER" | "CALENDAR" | "ACADEMIC"
}): string | null {
  const { receiptYearMode: year, receiptResetMode: reset } = values
  if (year === "ACADEMIC" && reset === "CALENDAR") {
    return "Non va insieme all'anno accademico nel numero: a gennaio si ripartirebbe da 1 con lo stesso anno, e i numeri si ripeterebbero. Scegli «Ogni anno accademico» o «Mai», oppure metti l'anno solare nel numero."
  }
  if (year === "CALENDAR" && reset === "ACADEMIC") {
    return "Non va insieme all'anno solare nel numero: a settembre si ripartirebbe da 1 con lo stesso anno, e i numeri si ripeterebbero. Scegli «Ogni anno solare» o «Mai», oppure metti l'anno accademico nel numero."
  }
  return null
}

export const ricevuteSchema = z.object({
  receiptPrefix: z
    .string()
    .trim()
    .min(1, { message: "Prefisso obbligatorio" })
    .max(20, { message: "Prefisso max 20 caratteri" })
    .regex(/^[A-Za-z0-9/_-]+$/, {
      message: "Caratteri ammessi: A-Z 0-9 / _ -",
    }),
  receiptNumber: z
    .number()
    .int()
    .min(0, { message: "Il contatore deve essere ≥ 0" })
    .max(9_999_999, { message: "Contatore troppo grande" }),
  // Scelte chiuse: un campo libero dove scrivere il formato sarebbe un modo
  // per rompere la numerazione fiscale per sbaglio
  receiptYearMode: z.enum(["NONE", "CALENDAR", "ACADEMIC"]),
  receiptResetMode: z.enum(["NEVER", "CALENDAR", "ACADEMIC"]),
  receiptDigits: z
    .number()
    .int()
    .min(1, { message: "Almeno 1 cifra" })
    .max(6, { message: "Massimo 6 cifre" }),
  receiptFooter: z
    .string()
    .trim()
    .max(500, { message: "Footer max 500 caratteri" })
    .optional()
    .or(z.literal("")),
}).superRefine((values, ctx) => {
  const message = receiptNumberingConflict(values)
  // Sotto "Riparte da 1": è la scelta che di solito si tocca per ultima
  if (message) {
    ctx.addIssue({ code: "custom", path: ["receiptResetMode"], message })
  }
})

export type RicevuteValues = z.infer<typeof ricevuteSchema>

// ============================================================================
// Tab Account — profilo personale
// ============================================================================
export const profileSchema = z.object({
  firstName: nonEmptyStringSchema("Nome"),
  lastName: nonEmptyStringSchema("Cognome"),
  email: emailRequiredSchema,
  phone: phoneSchema,
  themePreference: z.enum(["light", "dark", "system"]),
  localePreference: z.enum(["it", "en"]),
})

export type ProfileValues = z.infer<typeof profileSchema>

// Password change
export const changePasswordSchema = z
  .object({
    // La regola è quella di Supabase, copiata in PASSWORD_POLICY
    newPassword: z
      .string()
      .max(PASSWORD_MAX_LENGTH, { message: `Massimo ${PASSWORD_MAX_LENGTH} caratteri` })
      .superRefine((value, ctx) => {
        const problems = passwordPolicyProblems(value, PASSWORD_POLICY)
        if (problems.length > 0) {
          ctx.addIssue({ code: "custom", message: policyMessage(problems) })
        }
      }),
    confirmPassword: z.string(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: "Le password non coincidono",
    path: ["confirmPassword"],
  })

// Impostazioni › Account: la password attuale serve sempre, un iPad lasciato
// aperto non deve bastare
export const accountPasswordSchema = changePasswordSchema.safeExtend({
  currentPassword: z
    .string()
    .min(1, { message: "Scrivi la password attuale" })
    .max(PASSWORD_MAX_LENGTH, { message: `Massimo ${PASSWORD_MAX_LENGTH} caratteri` }),
})

export type AccountPasswordValues = z.infer<typeof accountPasswordSchema>

// /imposta-password: la password attuale serve solo se la sessione non viene
// da un link personale appena aperto (src/lib/auth/recent-otp.ts). Il
// server decide se è richiesta; qui è facoltativa
export const setOwnPasswordSchema = changePasswordSchema.safeExtend({
  currentPassword: z.string().max(72).optional().or(z.literal("")),
})

export type SetOwnPasswordValues = z.infer<typeof setOwnPasswordSchema>

// ============================================================================
// Tab Admin — invite
// ============================================================================
export const adminInviteSchema = z.object({
  email: emailRequiredSchema,
  firstName: z.string().trim().max(100).optional().or(z.literal("")),
  lastName: z.string().trim().max(100).optional().or(z.literal("")),
})

export type AdminInviteValues = z.infer<typeof adminInviteSchema>

// Referente tessere: nome e cognome servono (sono nell'email e nell'audit)
export const cardManagerInviteSchema = z.object({
  email: emailRequiredSchema,
  firstName: z.string().trim().min(1, { message: "Nome obbligatorio" }).max(100),
  lastName: z.string().trim().min(1, { message: "Cognome obbligatorio" }).max(100),
})

export type CardManagerInviteValues = z.infer<typeof cardManagerInviteSchema>
