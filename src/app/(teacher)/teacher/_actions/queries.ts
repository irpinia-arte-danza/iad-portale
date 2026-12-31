import "server-only"

import { ACTIVE_ENROLLMENT } from "@/lib/enrollments/active-enrollment"
import { CURRENT_CERTIFICATE_ORDER } from "@/lib/medical-certificates/certificate-status"
import { prisma } from "@/lib/prisma"
import { notEndedOn, scheduleNote, validOn } from "@/lib/schedules/schedule-validity"
import { todayDateOnly } from "@/lib/utils/date-only"

// Tutte le query sono filtrate per teacherId tramite TeacherCourse M2M.
// Insegnante vede SOLO i corsi assegnati (no fee, no finanze, no altri corsi).
//
// E nessun dato dei genitori: all'insegnante servono le allieve in sala, non
// chi le accompagna. Fino a ieri la pagina del corso selezionava nome e
// telefono del genitore principale e li mostrava con un tasto «chiama»; i
// recapiti delle famiglie restano alla segreteria.

export async function getTeacherProfile(teacherId: string) {
  return prisma.teacher.findUnique({
    where: { id: teacherId },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
    },
  })
}

export async function getMyCourses(teacherId: string) {
  // Corsi M2M dell'insegnante. Esclude monthlyFeeCents/trimesterFeeCents
  // (no finanze a teacher). Include count allieve attive AY corrente.
  const today = todayDateOnly()
  const links = await prisma.teacherCourse.findMany({
    where: {
      teacher: { id: teacherId, deletedAt: null },
      course: { deletedAt: null },
    },
    select: {
      isPrimary: true,
      course: {
        select: {
          id: true,
          name: true,
          type: true,
          isActive: true,
          schedules: {
            where: notEndedOn(today),
            select: {
              id: true,
              dayOfWeek: true,
              startTime: true,
              endTime: true,
              location: true,
              validFrom: true,
              validTo: true,
            },
            orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
          },
          _count: {
            select: {
              enrollments: {
                where: ACTIVE_ENROLLMENT,
              },
            },
          },
        },
      },
    },
    orderBy: { course: { name: "asc" } },
  })

  return links
    .filter((l) => l.course.isActive)
    .map((l) => ({
      isPrimary: l.isPrimary,
      id: l.course.id,
      name: l.course.name,
      type: l.course.type,
      schedules: l.course.schedules.map((s) => ({
        ...s,
        // «dal 12/01»: due orari nella stessa riga, uno vale adesso e uno dopo
        note: scheduleNote(s, l.course.schedules, today),
      })),
      activeEnrollments: l.course._count.enrollments,
    }))
}

export type TeacherCourseSummary = Awaited<
  ReturnType<typeof getMyCourses>
>[number]

function startOfDayUtc(d: Date): Date {
  const x = new Date(d)
  x.setUTCHours(0, 0, 0, 0)
  return x
}

function endOfDayUtc(d: Date): Date {
  const x = new Date(d)
  x.setUTCHours(23, 59, 59, 999)
  return x
}

export async function getTodayLessons(teacherId: string) {
  // Lezioni del giorno per i corsi del teacher. Match via Lesson.schedule.course
  const today = new Date()
  const todayStart = startOfDayUtc(today)
  const todayEnd = endOfDayUtc(today)

  const lessons = await prisma.lesson.findMany({
    where: {
      date: { gte: todayStart, lte: todayEnd },
      schedule: {
        course: {
          teacherCourses: { some: { teacherId } },
        },
      },
    },
    select: {
      id: true,
      date: true,
      startTime: true,
      endTime: true,
      status: true,
      schedule: {
        select: {
          // L'id serve alla dashboard per accoppiare la lezione al suo orario
          // (un corso può avere due orari nello stesso giorno)
          id: true,
          location: true,
          course: { select: { id: true, name: true } },
        },
      },
      _count: { select: { attendances: true } },
    },
    orderBy: { startTime: "asc" },
  })

  return lessons
}

export type TodayLesson = Awaited<ReturnType<typeof getTodayLessons>>[number]

export async function getTodaySchedules(teacherId: string) {
  // CourseSchedule che cadono oggi (dayOfWeek match) per i corsi del teacher,
  // validi alla data di oggi. Usato per mostrare "lezione di oggi" anche
  // quando Lesson non è ancora stata creata (insegnante deve aprirla).
  const today = todayDateOnly()
  const dow = today.getUTCDay() // 0=Domenica
  return prisma.courseSchedule.findMany({
    where: {
      dayOfWeek: dow,
      ...validOn(today),
      course: {
        isActive: true,
        teacherCourses: { some: { teacherId } },
      },
    },
    select: {
      id: true,
      dayOfWeek: true,
      startTime: true,
      endTime: true,
      location: true,
      course: { select: { id: true, name: true } },
    },
    orderBy: { startTime: "asc" },
  })
}

export type TodaySchedule = Awaited<
  ReturnType<typeof getTodaySchedules>
>[number]

export async function getUpcomingLessons(teacherId: string, take = 3) {
  // Prossime N lezioni programmate per i corsi del teacher, dopo oggi.
  const tomorrow = new Date()
  tomorrow.setUTCHours(0, 0, 0, 0)
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)

  return prisma.lesson.findMany({
    where: {
      date: { gte: tomorrow },
      status: "SCHEDULED",
      schedule: {
        course: { teacherCourses: { some: { teacherId } } },
      },
    },
    select: {
      id: true,
      date: true,
      startTime: true,
      endTime: true,
      schedule: {
        select: {
          location: true,
          course: { select: { id: true, name: true } },
        },
      },
    },
    orderBy: [{ date: "asc" }, { startTime: "asc" }],
    take,
  })
}

export type UpcomingLesson = Awaited<
  ReturnType<typeof getUpcomingLessons>
>[number]

export async function getRecentAttendanceStats(teacherId: string) {
  // Stats presenze ultimi 30gg per i corsi del teacher (count per status).
  const since = new Date()
  since.setUTCDate(since.getUTCDate() - 30)

  const grouped = await prisma.attendance.groupBy({
    by: ["status"],
    where: {
      lesson: {
        date: { gte: since },
        schedule: {
          course: { teacherCourses: { some: { teacherId } } },
        },
      },
    },
    _count: { _all: true },
  })

  let present = 0
  let absent = 0
  let justified = 0
  for (const g of grouped) {
    if (g.status === "PRESENT") present = g._count._all
    else if (g.status === "ABSENT") absent = g._count._all
    else if (g.status === "JUSTIFIED") justified = g._count._all
  }
  const total = present + absent + justified
  return { present, absent, justified, total }
}

export type AttendanceStats = Awaited<
  ReturnType<typeof getRecentAttendanceStats>
>

// Le allieve di un corso assegnato all'insegnante, per la pagina del corso:
// nome, data di nascita e la scadenza del certificato corrente. Chi la chiama
// ha già verificato che il corso sia suo. Niente genitori, niente recapiti.
export async function getCourseRoster(courseId: string) {
  return prisma.courseEnrollment.findMany({
    where: { courseId, ...ACTIVE_ENROLLMENT },
    select: {
      athlete: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          dateOfBirth: true,
          // Certificato corrente: quelli nel Cestino non contano. Solo la
          // scadenza: il file e il medico non riguardano la sala
          medicalCertificates: {
            where: { deletedAt: null },
            orderBy: CURRENT_CERTIFICATE_ORDER,
            take: 1,
            select: { expiryDate: true },
          },
        },
      },
    },
    orderBy: [
      { athlete: { lastName: "asc" } },
      { athlete: { firstName: "asc" } },
    ],
  })
}

export type CourseRosterRow = Awaited<
  ReturnType<typeof getCourseRoster>
>[number]
