import "server-only"

import type { PortalScope } from "@/lib/auth/portal-scope"
import { personalDataScopeWhere } from "@/lib/auth/portal-visibility"
import { prisma } from "@/lib/prisma"
import { ACTIVE_PARTICIPANT } from "@/lib/events/active-participant"

function startOfUTCToday(): Date {
  const now = new Date()
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  )
}

export type ParentStageItem = {
  id: string
  title: string
  description: string | null
  date: Date
  startTime: string
  endTime: string
  location: string | null
  feeCents: number
  capacity: number
  enrolledCount: number
  registrationDeadline: Date | null
  // Si può iscrivere qualcuna: iscrizioni aperte e almeno una non iscritta
  openForEnrollment: boolean
  registrationClosed: boolean
  // Chiuse perché è passato il termine (e non a mano dalla segreteria)
  deadlinePassed: boolean
  myAthletes: {
    id: string
    firstName: string
    lastName: string
    alreadyEnrolled: boolean
    enrollmentId: string | null
    paid: boolean
    // La rata dello stage ancora aperta
    due: { amountCents: number; dueDate: Date } | null
  }[]
}

export async function listStagesForPortal(
  scope: PortalScope,
): Promise<ParentStageItem[]> {
  const today = startOfUTCToday()

  // 1) Stage in AA corrente, futuri, non cancellati
  const stages = await prisma.stage.findMany({
    where: {
      deletedAt: null,
      academicYear: { isCurrent: true },
      date: { gte: today },
    },
    orderBy: { date: "asc" },
    include: {
      _count: { select: { enrollments: { where: ACTIVE_PARTICIPANT } } },
    },
  })

  if (stages.length === 0) return []

  // 2) Chi si può iscrivere, con lo stesso filtro dell'iscrizione: le figlie
  // minorenni, oppure sé stessa. Una maggiorenne si iscrive dalla sua area
  const athletes = await prisma.athlete.findMany({
    where: { deletedAt: null, ...personalDataScopeWhere(scope) },
    select: { id: true, firstName: true, lastName: true },
    orderBy: { firstName: "asc" },
  })
  if (athletes.length === 0) return []

  // 3) Iscrizioni esistenti per quegli stage/atleti
  const stageIds = stages.map((s) => s.id)
  const athleteIds = athletes.map((a) => a.id)
  const existingEnrollments = await prisma.stageEnrollment.findMany({
    where: {
      stageId: { in: stageIds },
      athleteId: { in: athleteIds },
    },
    select: {
      id: true,
      stageId: true,
      athleteId: true,
      paid: true,
      paymentSchedule: {
        select: { amountCents: true, dueDate: true, status: true },
      },
    },
  })
  const enrolledMap = new Map<string, (typeof existingEnrollments)[number]>()
  for (const e of existingEnrollments) {
    enrolledMap.set(`${e.stageId}::${e.athleteId}`, e)
  }

  return stages
    .map((s) => {
      const myAthletesForStage = athletes.map((a) => {
        const enr = enrolledMap.get(`${s.id}::${a.id}`) ?? null
        return {
          id: a.id,
          firstName: a.firstName,
          lastName: a.lastName,
          alreadyEnrolled: enr !== null,
          enrollmentId: enr?.id ?? null,
          paid: enr?.paid ?? false,
          due:
            enr?.paymentSchedule &&
            ["DUE", "OVERDUE"].includes(enr.paymentSchedule.status)
              ? {
                  amountCents: enr.paymentSchedule.amountCents,
                  dueDate: enr.paymentSchedule.dueDate,
                }
              : null,
        }
      })
      const deadlinePassed =
        s.registrationDeadline !== null && s.registrationDeadline < today
      const registrationClosed = !s.registrationOpen || deadlinePassed
      const openForEnrollment =
        !registrationClosed && myAthletesForStage.some((a) => !a.alreadyEnrolled)

      return {
        id: s.id,
        title: s.title,
        description: s.description,
        date: s.date,
        startTime: s.startTime,
        endTime: s.endTime,
        location: s.location,
        feeCents: s.feeCents,
        capacity: s.capacity,
        enrolledCount: s._count.enrollments,
        registrationDeadline: s.registrationDeadline,
        openForEnrollment,
        registrationClosed,
        deadlinePassed,
        myAthletes: myAthletesForStage,
      }
    })
    .filter(
      (s) => s.openForEnrollment || s.myAthletes.some((a) => a.alreadyEnrolled),
    )
}

export async function countOpenStagesForPortal(
  scope: PortalScope,
): Promise<number> {
  const stages = await listStagesForPortal(scope)
  return stages.filter((s) => s.openForEnrollment).length
}
