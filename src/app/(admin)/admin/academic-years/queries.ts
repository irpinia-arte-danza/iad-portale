import "server-only"

import { UNUSED_ACADEMIC_YEAR } from "@/lib/academic-years/unused-year"
import { prisma } from "@/lib/prisma"
import { requireAdmin } from "@/lib/auth/require-admin"

export async function listAcademicYears() {
  await requireAdmin()
  const [years, unused] = await Promise.all([
    prisma.academicYear.findMany({
      orderBy: [{ startDate: "desc" }],
      include: {
        _count: {
          select: {
            enrollments: { where: { deletedAt: null } },
            payments: true,
            lessons: true,
          },
        },
      },
    }),
    prisma.academicYear.findMany({
      where: { isCurrent: false, ...UNUSED_ACADEMIC_YEAR },
      select: { id: true },
    }),
  ])
  const deletable = new Set(unused.map((y) => y.id))
  return years.map((y) => ({ ...y, canDelete: deletable.has(y.id) }))
}

export type AcademicYearRow = Awaited<
  ReturnType<typeof listAcademicYears>
>[number]

export async function getAcademicYearStats(id: string) {
  await requireAdmin()
  return prisma.academicYear.findUnique({
    where: { id },
    select: {
      id: true,
      label: true,
      isCurrent: true,
      _count: {
        select: {
          enrollments: { where: { deletedAt: null } },
          payments: true,
          lessons: true,
        },
      },
    },
  })
}
