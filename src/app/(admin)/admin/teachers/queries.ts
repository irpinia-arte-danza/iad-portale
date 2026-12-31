import { Prisma } from "@prisma/client"

import { prisma } from "@/lib/prisma"
import { nameSearchWhere } from "@/lib/search/person-search"
import { requireAdmin } from "@/lib/auth/require-admin"
import { ACTIVE_ENROLLMENT } from "@/lib/enrollments/active-enrollment"

type ListFilters = {
  search?: string
  limit?: number
  offset?: number
}

const DEFAULT_LIMIT = 50

export async function listTeachers(filters: ListFilters = {}) {
  await requireAdmin()

  const { search = "", limit = DEFAULT_LIMIT, offset = 0 } = filters
  const byName = nameSearchWhere(search)

  const where: Prisma.TeacherWhereInput = {
    deletedAt: null,
    ...(byName
      ? {
          OR: [
            byName,
            { email: { contains: search.trim(), mode: "insensitive" } },
          ],
        }
      : {}),
  }

  const [items, totalCount] = await Promise.all([
    prisma.teacher.findMany({
      where,
      include: {
        _count: {
          select: { courses: true, teacherCourses: true },
        },
      },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      take: limit,
      skip: offset,
    }),
    prisma.teacher.count({ where }),
  ])

  return { items, totalCount }
}

const teacherWithRelations = Prisma.validator<Prisma.TeacherDefaultArgs>()({
  include: {
    // Legacy 1:N (deprecated). Mantenuto per backward compat ma il rendering
    // dovrebbe ora usare teacherCourses (M2M).
    courses: {
      select: {
        id: true,
        name: true,
        type: true,
        isActive: true,
        _count: { select: { enrollments: { where: ACTIVE_ENROLLMENT } } },
      },
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
    },
    teacherCourses: {
      select: {
        isPrimary: true,
        course: {
          select: {
            id: true,
            name: true,
            type: true,
            isActive: true,
            _count: { select: { enrollments: { where: ACTIVE_ENROLLMENT } } },
          },
        },
      },
      orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
    },
  },
})

export type TeacherWithRelations = Prisma.TeacherGetPayload<
  typeof teacherWithRelations
>

export async function getTeacherById(
  id: string,
): Promise<TeacherWithRelations | null> {
  await requireAdmin()

  return prisma.teacher.findUnique({
    where: { id, deletedAt: null },
    ...teacherWithRelations,
  })
}
