import "server-only"

import { Prisma } from "@prisma/client"

import { prisma } from "@/lib/prisma"
import { requireAdmin } from "@/lib/auth/require-admin"

const emailLogRowArgs = Prisma.validator<Prisma.EmailLogDefaultArgs>()({
  select: {
    id: true,
    sentAt: true,
    status: true,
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

export type EmailLogRow = Prisma.EmailLogGetPayload<typeof emailLogRowArgs>

export async function getAthleteEmailLog(
  athleteId: string,
): Promise<EmailLogRow[]> {
  await requireAdmin()

  return prisma.emailLog.findMany({
    where: { athleteId },
    orderBy: { sentAt: "desc" },
    ...emailLogRowArgs,
  })
}

export async function getParentEmailLog(
  parentId: string,
): Promise<EmailLogRow[]> {
  await requireAdmin()

  return prisma.emailLog.findMany({
    where: { parentId },
    orderBy: { sentAt: "desc" },
    ...emailLogRowArgs,
  })
}
