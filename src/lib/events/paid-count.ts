import "server-only"

import { prisma } from "@/lib/prisma"

// Quanti pagamenti ci sono dietro uno stage o un saggio che si sta per
// cancellare. Un pagamento che copre due rate conta una volta. Contano anche
// le allieve nel Cestino: i loro soldi sono stati incassati.

function distinctPayments(rows: { paymentId: string | null }[]): number {
  return new Set(rows.flatMap((r) => r.paymentId ?? [])).size
}

export async function countStagePayments(stageId: string): Promise<number> {
  const rows = await prisma.paymentSchedule.findMany({
    where: { paymentId: { not: null }, stageEnrollment: { stageId } },
    select: { paymentId: true },
  })
  return distinctPayments(rows)
}

export async function countShowcasePayments(showcaseId: string): Promise<number> {
  const rows = await prisma.paymentSchedule.findMany({
    where: {
      paymentId: { not: null },
      OR: [
        { showcaseParticipation: { showcaseId } },
        { costumeAssignment: { participation: { showcaseId } } },
      ],
    },
    select: { paymentId: true },
  })
  return distinctPayments(rows)
}
