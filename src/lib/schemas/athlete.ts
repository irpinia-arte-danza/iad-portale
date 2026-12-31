import { z } from "zod"
import { Gender } from "@prisma/client"

import {
  birthDateSchema,
  emailOptionalSchema,
  fiscalCodeSchema,
  nonEmptyStringSchema,
  phoneSchema,
} from "./common"
import { emailWithAccessSchema } from "./email-with-access"

export const genderOptions = [
  { value: Gender.F, label: "Femmina" },
  { value: Gender.M, label: "Maschio" },
  { value: Gender.OTHER, label: "Altro" },
] as const

export const athleteCreateSchema = z.object({
  firstName: nonEmptyStringSchema("Nome"),
  lastName: nonEmptyStringSchema("Cognome"),
  dateOfBirth: birthDateSchema,
  gender: z.enum(Gender),

  // Contatti dell'allieva. Facoltativi: per le minorenni le comunicazioni
  // vanno ai genitori e questi campi restano vuoti. Diventano l'unico
  // recapito per le maggiorenni senza genitori collegati (il corso adulti):
  // senza email non ricevono ricevute, solleciti, inviti agli stage, e non
  // possono avere l'accesso all'area riservata.
  //
  // Stessa validazione dei genitori.
  email: emailOptionalSchema,
  phone: phoneSchema,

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

  instructorNotes: z
    .string()
    .max(1000, "Note troppo lunghe (max 1000 caratteri)")
    .optional(),
})

export function athleteFormSchema({ hasAccess }: { hasAccess: boolean }) {
  if (!hasAccess) return athleteCreateSchema
  return athleteCreateSchema.extend({ email: emailWithAccessSchema("ATHLETE") })
}

export const athleteUpdateSchema = athleteCreateSchema.partial()

export type AthleteCreateValues = z.infer<typeof athleteCreateSchema>
export type AthleteUpdateValues = z.infer<typeof athleteUpdateSchema>
