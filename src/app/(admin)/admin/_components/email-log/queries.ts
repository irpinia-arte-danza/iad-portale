import "server-only"

import { Prisma } from "@prisma/client"

import { withFailureReason, type EmailFailureReason } from "@/lib/email/failure-reason"
import { prisma } from "@/lib/prisma"
import { requireAdmin } from "@/lib/auth/require-admin"

const emailLogRowArgs = Prisma.validator<Prisma.EmailLogDefaultArgs>()({
  select: {
    id: true,
    sentAt: true,
    status: true,
    errorMessage: true,
    milestoneKey: true,
    subject: true,
    bodyHtml: true,
    bodyText: true,
    recipientEmail: true,
    recipientName: true,
    athleteId: true,
    parentId: true,
    paymentScheduleId: true,
  },
})

export type EmailLogRow = Omit<
  Prisma.EmailLogGetPayload<typeof emailLogRowArgs>,
  "errorMessage"
> & { failureReason: EmailFailureReason | null }

export async function getAthleteEmailLog(
  athleteId: string,
): Promise<EmailLogRow[]> {
  await requireAdmin()

  const logs = await prisma.emailLog.findMany({
    where: { athleteId },
    orderBy: { sentAt: "desc" },
    ...emailLogRowArgs,
  })
  return logs.map(withFailureReason)
}

export async function getParentEmailLog(
  parentId: string,
): Promise<EmailLogRow[]> {
  await requireAdmin()

  const logs = await prisma.emailLog.findMany({
    where: { parentId },
    orderBy: { sentAt: "desc" },
    ...emailLogRowArgs,
  })
  return logs.map(withFailureReason)
}
