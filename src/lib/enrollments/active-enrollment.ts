import type { Prisma } from "@prisma/client"

// ─────────────────────────────────────────────────────────────────────────
// Chi è iscritta a un corso, adesso: anno corrente, non ritirata, iscrizione
// non annullata, allieva non nel Cestino.
//
// Una definizione sola per elenco Corsi, scheda corso, Insegnanti e area
// insegnante. Prima ognuno aveva la sua, e «Iscritte» contava anche le
// ritirate e gli anni passati.
// ─────────────────────────────────────────────────────────────────────────

export const ACTIVE_ENROLLMENT = {
  withdrawalDate: null,
  deletedAt: null,
  academicYear: { isCurrent: true },
  athlete: { deletedAt: null },
} as const satisfies Prisma.CourseEnrollmentWhereInput

// Per una scheda che ha già caricato le iscrizioni non annullate e deve
// dividere le iscritte dalle altre
export function isActiveEnrollment(enrollment: {
  withdrawalDate: Date | null
  academicYear: { isCurrent: boolean }
}): boolean {
  return enrollment.withdrawalDate === null && enrollment.academicYear.isCurrent
}
