import type { AccessProfileKind } from "@/lib/auth/access-status-types"

import { emailOptionalSchema } from "./common"

// Chi ha già un accesso entra con quell'email: si cambia, non si toglie
export const EMAIL_WITH_ACCESS: Record<AccessProfileKind, string> = {
  PARENT: "Email obbligatoria: il genitore ha già un accesso all'area riservata",
  TEACHER: "Email obbligatoria: l'insegnante ha già un accesso all'area riservata",
  ATHLETE: "Email obbligatoria: l'allieva ha già un accesso all'area riservata",
}

export const emailWithAccessSchema = (kind: AccessProfileKind) =>
  emailOptionalSchema.refine((email) => Boolean(email), {
    message: EMAIL_WITH_ACCESS[kind],
  })
