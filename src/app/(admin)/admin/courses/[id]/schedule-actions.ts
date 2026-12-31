"use server"

import { revalidatePath } from "next/cache"

import { Prisma } from "@prisma/client"

import { prisma } from "@/lib/prisma"
import { requireAdmin } from "@/lib/auth/require-admin"
import type { ActionResult } from "@/lib/schemas/common"
import { uuidSchema } from "@/lib/schemas/common"
import {
  courseScheduleSchema,
  scheduleChangeSchema,
  type CourseScheduleValues,
  type ScheduleChangeValues,
} from "@/lib/schemas/course-schedule"
import { previousDay, sameSlot } from "@/lib/schedules/schedule-validity"
import { formatDateShort, formatDateShortWithArticle } from "@/lib/utils/format"
import { toDateOnly, toDateOnlyOrNull } from "@/lib/utils/date-only"
import { logError } from "@/lib/logging/log-error"
import { GENERIC_ERROR_MESSAGE } from "@/lib/errors"

function mapPrismaError(error: unknown): string {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2025") return "Orario non trovato"
    if (error.code === "P2003") return "Riferimento a corso inesistente"
  }
  logError("[schedule action] unexpected error", error)
  return GENERIC_ERROR_MESSAGE
}

function revalidateCourse(courseId: string) {
  revalidatePath(`/admin/courses/${courseId}`)
  revalidatePath("/admin/courses")
}

export async function createSchedule(
  values: CourseScheduleValues,
): Promise<ActionResult<{ id: string }>> {
  const { userId } = await requireAdmin()

  const parsed = courseScheduleSchema.safeParse(values)
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Dati non validi",
    }
  }

  const { courseId, location, validTo, ...rest } = parsed.data

  try {
    const schedule = await prisma.courseSchedule.create({
      data: {
        ...rest,
        courseId,
        validFrom: toDateOnly(rest.validFrom),
        location: location && location !== "" ? location : null,
        validTo: toDateOnlyOrNull(validTo),
      },
      select: { id: true },
    })

    await prisma.auditLog.create({
      data: {
        userId,
        action: "SCHEDULE_CREATE",
        entityType: "CourseSchedule",
        entityId: schedule.id,
        changes: parsed.data as unknown as Prisma.InputJsonValue,
      },
    })

    revalidateCourse(courseId)
    return { ok: true, data: { id: schedule.id } }
  } catch (error) {
    return { ok: false, error: mapPrismaError(error) }
  }
}

export async function updateSchedule(
  scheduleId: string,
  values: CourseScheduleValues,
): Promise<ActionResult> {
  const { userId } = await requireAdmin()

  const idParsed = uuidSchema.safeParse(scheduleId)
  if (!idParsed.success) {
    return { ok: false, error: "Identificativo orario non valido" }
  }

  const parsed = courseScheduleSchema.safeParse(values)
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Dati non validi",
    }
  }

  const { courseId, location, validTo, ...rest } = parsed.data

  try {
    const existing = await prisma.courseSchedule.findUnique({
      where: { id: idParsed.data },
      select: { courseId: true },
    })
    if (!existing) return { ok: false, error: "Orario non trovato" }
    // Defense in depth: courseId del payload deve corrispondere a quello DB
    if (existing.courseId !== courseId) {
      return { ok: false, error: "Corso non corrispondente" }
    }

    await prisma.courseSchedule.update({
      where: { id: idParsed.data },
      data: {
        ...rest,
        validFrom: toDateOnly(rest.validFrom),
        location: location && location !== "" ? location : null,
        validTo: toDateOnlyOrNull(validTo),
      },
    })

    await prisma.auditLog.create({
      data: {
        userId,
        action: "SCHEDULE_UPDATE",
        entityType: "CourseSchedule",
        entityId: idParsed.data,
        changes: parsed.data as unknown as Prisma.InputJsonValue,
      },
    })

    revalidateCourse(courseId)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mapPrismaError(error) }
  }
}

// Cambio di orario da un giorno in poi: il vecchio si chiude al giorno prima
// e nasce il nuovo. Il vecchio non si riscrive: fino a quel giorno insegnante
// e genitori devono continuare a vederlo, e le sue lezioni restano sue.
export async function changeScheduleFrom(
  scheduleId: string,
  values: ScheduleChangeValues,
): Promise<ActionResult<{ id: string }>> {
  const { userId } = await requireAdmin()

  const idParsed = uuidSchema.safeParse(scheduleId)
  if (!idParsed.success) {
    return { ok: false, error: "Identificativo orario non valido" }
  }
  const parsed = scheduleChangeSchema.safeParse(values)
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Dati non validi",
    }
  }
  const from = toDateOnly(parsed.data.from)
  const slot = {
    dayOfWeek: parsed.data.dayOfWeek,
    startTime: parsed.data.startTime,
    endTime: parsed.data.endTime,
    location: parsed.data.location || null,
  }

  try {
    const existing = await prisma.courseSchedule.findUnique({
      where: { id: idParsed.data },
      select: {
        courseId: true,
        dayOfWeek: true,
        startTime: true,
        endTime: true,
        location: true,
        validFrom: true,
        validTo: true,
      },
    })
    if (!existing) return { ok: false, error: "Orario non trovato" }
    if (sameSlot(existing, slot)) {
      return { ok: false, error: "Il nuovo orario è uguale a quello di adesso" }
    }
    if (from.getTime() <= existing.validFrom.getTime()) {
      return {
        ok: false,
        error: `Questo orario comincia ${formatDateShortWithArticle(existing.validFrom)}: scegli una data successiva, oppure usa «Correggi un errore»`,
      }
    }
    if (existing.validTo && from.getTime() > existing.validTo.getTime()) {
      return {
        ok: false,
        error: `Questo orario finisce già ${formatDateShortWithArticle(existing.validTo)}`,
      }
    }

    // Lezioni già aperte con il vecchio orario dopo quella data: chiuderlo
    // prima le lascerebbe fuori dal suo periodo
    const lastLesson = await prisma.lesson.findFirst({
      where: { scheduleId: idParsed.data, date: { gte: from } },
      orderBy: { date: "desc" },
      select: { date: true },
    })
    if (lastLesson) {
      return {
        ok: false,
        error: `Con l'orario di adesso c'è già una lezione del ${formatDateShort(lastLesson.date)}: scegli una data successiva`,
      }
    }

    const created = await prisma.$transaction(async (tx) => {
      // Solo se nel frattempo nessuno l'ha chiuso: due invii insieme non
      // devono lasciare due orari nuovi
      const closed = await tx.courseSchedule.updateMany({
        where: {
          id: idParsed.data,
          validFrom: existing.validFrom,
          validTo: existing.validTo,
        },
        data: { validTo: previousDay(from) },
      })
      if (closed.count === 0) return null

      const next = await tx.courseSchedule.create({
        data: {
          ...slot,
          courseId: existing.courseId,
          validFrom: from,
          validTo: existing.validTo,
        },
        select: { id: true },
      })
      await tx.auditLog.create({
        data: {
          userId,
          action: "SCHEDULE_UPDATE",
          entityType: "CourseSchedule",
          entityId: idParsed.data,
          changes: {
            change: "CHANGE_FROM",
            from: from.toISOString().slice(0, 10),
            before: {
              dayOfWeek: existing.dayOfWeek,
              startTime: existing.startTime,
              endTime: existing.endTime,
              location: existing.location,
            },
            after: slot,
            newScheduleId: next.id,
          },
        },
      })
      return next
    })
    if (!created) {
      return {
        ok: false,
        error: "Questo orario è appena stato cambiato: ricarica la pagina",
      }
    }

    revalidateCourse(existing.courseId)
    return { ok: true, data: { id: created.id } }
  } catch (error) {
    return { ok: false, error: mapPrismaError(error) }
  }
}

export async function deleteSchedule(
  scheduleId: string,
): Promise<ActionResult> {
  const { userId } = await requireAdmin()

  const idParsed = uuidSchema.safeParse(scheduleId)
  if (!idParsed.success) {
    return { ok: false, error: "Identificativo orario non valido" }
  }

  try {
    const existing = await prisma.courseSchedule.findUnique({
      where: { id: idParsed.data },
      select: {
        courseId: true,
        _count: { select: { lessons: true } },
      },
    })
    if (!existing) return { ok: false, error: "Orario non trovato" }

    // Hard delete: blocca solo se ci sono Lesson collegate (history)
    if (existing._count.lessons > 0) {
      return {
        ok: false,
        error: `Impossibile eliminare: orario con ${existing._count.lessons} ${
          existing._count.lessons === 1 ? "lezione" : "lezioni"
        } registrate. Imposta una data fine validità.`,
      }
    }

    await prisma.courseSchedule.delete({
      where: { id: idParsed.data },
    })

    await prisma.auditLog.create({
      data: {
        userId,
        action: "SCHEDULE_DELETE",
        entityType: "CourseSchedule",
        entityId: idParsed.data,
      },
    })

    revalidateCourse(existing.courseId)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mapPrismaError(error) }
  }
}
