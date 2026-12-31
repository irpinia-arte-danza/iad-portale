import { Prisma } from "@prisma/client"

import { prisma } from "@/lib/prisma"
import { requireAdmin } from "@/lib/auth/require-admin"
import { ACTIVE_ENROLLMENT } from "@/lib/enrollments/active-enrollment"

export type CourseStatusFilter = "active" | "archived" | "all"

type ListFilters = {
  search?: string
  status?: CourseStatusFilter
  limit?: number
  offset?: number
}

const DEFAULT_LIMIT = 50

export async function listCourses(filters: ListFilters = {}) {
  await requireAdmin()

  const {
    search,
    status = "active",
    limit = DEFAULT_LIMIT,
    offset = 0,
  } = filters

  const where: Prisma.CourseWhereInput = {
    deletedAt: null,
    ...(status === "active"
      ? { isActive: true }
      : status === "archived"
        ? { isActive: false }
        : {}),
    ...(search && search.trim().length > 0
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { level: { contains: search, mode: "insensitive" } },
          ],
        }
      : {}),
  }

  const [items, totalCount] = await Promise.all([
    prisma.course.findMany({
      where,
      include: {
        teacher: {
          select: { id: true, firstName: true, lastName: true },
        },
        teacherCourses: {
          where: { teacher: { deletedAt: null } },
          orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
          select: {
            isPrimary: true,
            teacher: {
              select: { id: true, firstName: true, lastName: true },
            },
          },
        },
        _count: {
          select: { enrollments: { where: ACTIVE_ENROLLMENT } },
        },
      },
      orderBy: [{ name: "asc" }],
      take: limit,
      skip: offset,
    }),
    prisma.course.count({ where }),
  ])

  return { items, totalCount }
}

const courseWithRelations = Prisma.validator<Prisma.CourseDefaultArgs>()({
  include: {
    teacher: {
      select: { id: true, firstName: true, lastName: true },
    },
    teacherCourses: {
      where: { teacher: { deletedAt: null } },
      orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
      select: {
        isPrimary: true,
        teacher: {
          select: { id: true, firstName: true, lastName: true },
        },
      },
    },
    enrollments: {
      where: { deletedAt: null, athlete: { deletedAt: null } },
      include: {
        athlete: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            status: true,
          },
        },
        academicYear: {
          select: { id: true, label: true, isCurrent: true },
        },
      },
      // Per nome: in un elenco di allieve si cerca un cognome, non una data
      orderBy: [
        { athlete: { lastName: "asc" } },
        { athlete: { firstName: "asc" } },
        { academicYear: { label: "desc" } },
      ],
    },
    schedules: {
      orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }, { validFrom: "asc" }],
    },
  },
})

export type CourseWithRelations = Prisma.CourseGetPayload<
  typeof courseWithRelations
>

export async function getCourseById(
  id: string,
): Promise<CourseWithRelations | null> {
  await requireAdmin()

  // findFirst (non findUnique) per poter combinare filtro deletedAt:null
  return prisma.course.findFirst({
    where: { id, deletedAt: null },
    ...courseWithRelations,
  })
}

export async function getCourseStatusCounts() {
  await requireAdmin()
  const [active, archived] = await Promise.all([
    prisma.course.count({ where: { isActive: true, deletedAt: null } }),
    prisma.course.count({ where: { isActive: false, deletedAt: null } }),
  ])
  return { active, archived, all: active + archived }
}

export async function listActiveTeachers() {
  await requireAdmin()

  return prisma.teacher.findMany({
    where: { deletedAt: null, isActive: true },
    select: { id: true, firstName: true, lastName: true },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  })
}
