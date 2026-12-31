"use server"

import { revalidatePath } from "next/cache"

import { AttendanceStatus, Prisma } from "@prisma/client"
import { z } from "zod"

import { prisma } from "@/lib/prisma"
import { attendanceEditCutoff } from "@/lib/attendance/edit-window"
import { ACTIVE_ENROLLMENT } from "@/lib/enrollments/active-enrollment"
import { requireTeacher } from "@/lib/auth/require-teacher"
import type { ActionResult } from "@/lib/schemas/common"
import { uuidSchema } from "@/lib/schemas/common"
import { scheduleStateOn } from "@/lib/schedules/schedule-validity"
import { todayDateOnly } from "@/lib/utils/date-only"
import { logError } from "@/lib/logging/log-error"

// ─────────────────────────────────────────────────────────────────────
// Helper: verifica che il corso sia tra i corsi assegnati al teacher.
// Usato per ogni mutation per prevenire IDOR cross-teacher.
// ─────────────────────────────────────────────────────────────────────
async function assertTeacherOwnsCourse(
  teacherId: string,
  courseId: string,
): Promise<boolean> {
  const link = await prisma.teacherCourse.findFirst({
    where: { teacherId, courseId },
    select: { id: true },
  })
  return !!link
}

// ─────────────────────────────────────────────────────────────────────
// createOrFindTodayLesson: idempotente, riusa Lesson esistente
// per (scheduleId, today) o ne crea una nuova.
// ─────────────────────────────────────────────────────────────────────
export async function createOrFindTodayLesson(
  scheduleId: string,
): Promise<ActionResult<{ lessonId: string }>> {
  const { teacherId } = await requireTeacher()

  const idParsed = uuidSchema.safeParse(scheduleId)
  if (!idParsed.success) {
    return { ok: false, error: "Identificativo schedule non valido" }
  }

  const schedule = await prisma.courseSchedule.findUnique({
    where: { id: idParsed.data },
    select: {
      id: true,
      dayOfWeek: true,
      startTime: true,
      endTime: true,
      validFrom: true,
      validTo: true,
      courseId: true,
    },
  })

  if (!schedule) {
    return { ok: false, error: "Orario non trovato" }
  }

  // IDOR check
  if (!(await assertTeacherOwnsCourse(teacherId, schedule.courseId))) {
    return { ok: false, error: "Non sei insegnante di questo corso" }
  }

  // Validità schedule alla data di oggi
  const today = todayDateOnly()
  if (scheduleStateOn(schedule, today) !== "current") {
    return { ok: false, error: "Orario non valido per oggi" }
  }
  if (schedule.dayOfWeek !== today.getUTCDay()) {
    return { ok: false, error: "Orario non corrisponde al giorno corrente" }
  }

  // AcademicYear corrente
  const ay = await prisma.academicYear.findFirst({
    where: { isCurrent: true },
    select: { id: true },
  })
  if (!ay) {
    return { ok: false, error: "Anno accademico corrente non configurato" }
  }

  // Idempotente: cerca Lesson esistente per (scheduleId, date=today)
  const findToday = () =>
    prisma.lesson.findFirst({
      where: {
        scheduleId: schedule.id,
        date: today,
      },
      select: { id: true },
    })
  const existing = await findToday()
  if (existing) {
    return { ok: true, data: { lessonId: existing.id } }
  }

  try {
    const lesson = await prisma.lesson.create({
      data: {
        scheduleId: schedule.id,
        academicYearId: ay.id,
        date: today,
        startTime: schedule.startTime,
        endTime: schedule.endTime,
        status: "SCHEDULED",
      },
      select: { id: true },
    })
    // Niente revalidatePath qui: la funzione gira anche dentro il rendering
    // della pagina ponte /teacher/sessions/new, dove Next non lo permette
    // (la lezione veniva creata ma la pagina finiva in errore). La dashboard
    // è dinamica e rilegge le lezioni a ogni apertura.
    return { ok: true, data: { lessonId: lesson.id } }
  } catch (error) {
    // Un'altra insegnante l'ha aperta nello stesso momento: il vincolo unico
    // rifiuta la seconda riga, e si lavora tutte su quella che c'è
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const winner = await findToday()
      if (winner) return { ok: true, data: { lessonId: winner.id } }
    }
    logError("[teacher session] create lesson failed", error)
    return { ok: false, error: "Errore creazione lezione" }
  }
}

// ─────────────────────────────────────────────────────────────────────
// saveAttendance: batch upsert presenze per una lezione
// ─────────────────────────────────────────────────────────────────────
const attendanceItemSchema = z.object({
  athleteId: z.string().uuid(),
  status: z.nativeEnum(AttendanceStatus),
  notes: z.string().max(500).optional().nullable(),
})

const saveAttendanceSchema = z.object({
  lessonId: z.string().uuid(),
  items: z.array(attendanceItemSchema).max(200),
})

export type AttendanceItem = z.infer<typeof attendanceItemSchema>

export async function saveAttendance(
  values: z.infer<typeof saveAttendanceSchema>,
): Promise<ActionResult> {
  const { userId, teacherId } = await requireTeacher()

  const parsed = saveAttendanceSchema.safeParse(values)
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Dati non validi",
    }
  }

  const lesson = await prisma.lesson.findUnique({
    where: { id: parsed.data.lessonId },
    select: {
      id: true,
      status: true,
      date: true,
      schedule: { select: { courseId: true, course: { select: { deletedAt: true } } } },
    },
  })

  if (!lesson || lesson.schedule.course.deletedAt) {
    return { ok: false, error: "Lezione non trovata" }
  }

  // Le presenze si segnano in sala, al massimo con qualche giorno di
  // ritardo: una lezione più vecchia di una settimana non si riscrive
  if (lesson.date < attendanceEditCutoff(new Date())) {
    return {
      ok: false,
      error: "Lezione di più di 7 giorni fa: le presenze non si modificano più",
    }
  }

  // IDOR check: il corso della lezione deve essere assegnato al teacher
  if (!(await assertTeacherOwnsCourse(teacherId, lesson.schedule.courseId))) {
    return { ok: false, error: "Non sei insegnante di questo corso" }
  }

  if (lesson.status === "CANCELLED") {
    return { ok: false, error: "Lezione annullata, non registrabile" }
  }

  // Verifica che gli athleteId siano effettivamente iscritti al corso
  // nell'AY corrente (defense in depth contro athleteId arbitrari)
  const athleteIds = parsed.data.items.map((i) => i.athleteId)
  const validEnrollments = await prisma.courseEnrollment.findMany({
    where: {
      courseId: lesson.schedule.courseId,
      athleteId: { in: athleteIds },
      ...ACTIVE_ENROLLMENT,
    },
    select: { athleteId: true },
  })
  const validIds = new Set(validEnrollments.map((e) => e.athleteId))
  const invalidItems = parsed.data.items.filter(
    (i) => !validIds.has(i.athleteId),
  )
  if (invalidItems.length > 0) {
    return {
      ok: false,
      error: `${invalidItems.length} ${invalidItems.length === 1 ? "allieva non iscritta al corso" : "allieve non iscritte al corso"}`,
    }
  }

  try {
    await prisma.$transaction(async (tx) => {
      for (const item of parsed.data.items) {
        await tx.attendance.upsert({
          where: {
            lessonId_athleteId: {
              lessonId: lesson.id,
              athleteId: item.athleteId,
            },
          },
          update: {
            status: item.status,
            notes: item.notes ?? null,
            markedBy: userId,
            markedAt: new Date(),
          },
          create: {
            lessonId: lesson.id,
            athleteId: item.athleteId,
            status: item.status,
            notes: item.notes ?? null,
            markedBy: userId,
          },
        })
      }
      await tx.lesson.update({
        where: { id: lesson.id },
        data: { status: "COMPLETED" },
      })
    })

    revalidatePath(`/teacher/sessions/${lesson.id}`)
    revalidatePath("/teacher/dashboard")
    return { ok: true }
  } catch (error) {
    logError("[teacher session] save attendance failed", error)
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2003") {
        return { ok: false, error: "Un dato collegato non esiste più: ricarica la pagina e riprova" }
      }
    }
    return { ok: false, error: "Errore salvataggio presenze" }
  }
}
