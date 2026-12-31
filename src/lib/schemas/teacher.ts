import { z } from "zod"

import {
  emailOptionalSchema,
  fiscalCodeSchema,
  nonEmptyStringSchema,
  phoneSchema,
} from "./common"
import { emailWithAccessSchema } from "./email-with-access"

export const teacherCreateSchema = z.object({
  firstName: nonEmptyStringSchema("Nome"),
  lastName: nonEmptyStringSchema("Cognome"),
  email: emailOptionalSchema,
  phone: phoneSchema,
  fiscalCode: fiscalCodeSchema,
  qualifications: z.string().trim().max(500).optional(),
})

export function teacherFormSchema({ hasAccess }: { hasAccess: boolean }) {
  if (!hasAccess) return teacherCreateSchema
  return teacherCreateSchema.extend({ email: emailWithAccessSchema("TEACHER") })
}

export const teacherUpdateSchema = teacherCreateSchema.partial()

export type TeacherCreateValues = z.infer<typeof teacherCreateSchema>
export type TeacherUpdateValues = z.infer<typeof teacherUpdateSchema>
