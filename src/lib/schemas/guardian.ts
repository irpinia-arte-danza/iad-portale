import { z } from "zod"
import { ParentRelationship } from "@prisma/client"

import {
  emailOptionalSchema,
  fiscalCodeSchema,
  nonEmptyStringSchema,
  phoneSchema,
  uuidSchema,
} from "./common"

export const relationshipOptions = [
  { value: ParentRelationship.MOTHER, label: "Madre" },
  { value: ParentRelationship.FATHER, label: "Padre" },
  { value: ParentRelationship.GRANDPARENT, label: "Nonno/a" },
  { value: ParentRelationship.TUTOR, label: "Tutore" },
  { value: ParentRelationship.OTHER, label: "Altro" },
] as const

export const guardianRelationSchema = z.object({
  relationship: z.enum(ParentRelationship),
  isPrimaryContact: z.boolean(),
  isPrimaryPayer: z.boolean(),
  isPickupAuthorized: z.boolean(),
  hasParentalAuthority: z.boolean(),
})

export type GuardianRelationValues = z.infer<typeof guardianRelationSchema>

// «Aggiungi figlia» dalla scheda del genitore: si chiede solo la parentela
export const newDaughterGuardianSchema = z.object({
  parentId: uuidSchema,
  relationship: z.enum(ParentRelationship),
})

export type NewDaughterGuardian = z.infer<typeof newDaughterGuardianSchema>

export const newGuardianParentSchema = z.object({
  firstName: nonEmptyStringSchema("Nome"),
  lastName: nonEmptyStringSchema("Cognome"),
  email: emailOptionalSchema,
  phone: phoneSchema,
  fiscalCode: fiscalCodeSchema,
})

export type NewGuardianParentValues = z.infer<typeof newGuardianParentSchema>
