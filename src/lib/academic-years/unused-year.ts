import type { Prisma } from "@prisma/client"

// Anno a cui non è collegato niente: l'unico che si può eliminare. Conta
// anche quello che sta nel Cestino, che si può ancora ripristinare.
export const UNUSED_ACADEMIC_YEAR = {
  enrollments: { none: {} },
  paymentSchedules: { none: {} },
  payments: { none: {} },
  lessons: { none: {} },
  expenses: { none: {} },
  stages: { none: {} },
  showcase: { is: null },
} satisfies Prisma.AcademicYearWhereInput
