import { z } from "zod"
import {
  birthDateSchema,
  emailOptionalSchema,
  fiscalCodeSchema,
  nonEmptyStringSchema,
  phoneSchema,
} from "./common"

// Relationship enum values per UI dropdown
export const parentRelationshipOptions = [
  { value: "MOTHER", label: "Madre" },
  { value: "FATHER", label: "Padre" },
  { value: "GRANDPARENT", label: "Nonno/Nonna" },
  { value: "TUTOR", label: "Tutore" },
  { value: "OTHER", label: "Altro" },
] as const

// Schema create (form)
export const parentCreateSchema = z.object({
  firstName: nonEmptyStringSchema("Nome"),
  lastName: nonEmptyStringSchema("Cognome"),
  // Facoltativi: chi non li ha dati va inserito lo stesso, e su un genitore
  // senza email si devono poter correggere gli altri campi
  email: emailOptionalSchema,
  phone: phoneSchema,
  receivesEmailCommunications: z.boolean(),
  remindersEnabled: z.boolean(),

  dateOfBirth: birthDateSchema.optional(),
  fiscalCode: fiscalCodeSchema,
  placeOfBirth: z.string().trim().max(100).optional(),
  provinceOfBirth: z
    .string()
    .trim()
    .length(2, "Provincia: 2 lettere (es. AV)")
    .toUpperCase()
    .optional()
    .or(z.literal("")),

  residenceStreet: z.string().trim().max(200).optional(),
  residenceNumber: z.string().trim().max(20).optional(),
  residenceCity: z.string().trim().max(100).optional(),
  residenceProvince: z
    .string()
    .trim()
    .length(2, "Provincia: 2 lettere (es. AV)")
    .toUpperCase()
    .optional()
    .or(z.literal("")),
  residenceCap: z
    .string()
    .trim()
    .regex(/^\d{5}$/, "CAP: 5 cifre")
    .optional()
    .or(z.literal("")),
})

// Chi ha già un accesso entra con quell'email: si cambia, non si toglie
export const PARENT_EMAIL_WITH_ACCESS =
  "Email obbligatoria: il genitore ha già un accesso all'area riservata"

export function parentFormSchema({ hasAccess }: { hasAccess: boolean }) {
  if (!hasAccess) return parentCreateSchema
  return parentCreateSchema.extend({
    email: emailOptionalSchema.refine((email) => Boolean(email), {
      message: PARENT_EMAIL_WITH_ACCESS,
    }),
  })
}

// Schema update (parziale)
export const parentUpdateSchema = parentCreateSchema.partial()

// Type inferred per form
export type ParentCreateValues = z.infer<typeof parentCreateSchema>
export type ParentUpdateValues = z.infer<typeof parentUpdateSchema>
