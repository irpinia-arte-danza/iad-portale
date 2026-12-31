import "server-only"

import { ACTIVE_PARTICIPANT } from "@/lib/events/active-participant"
import { prisma } from "@/lib/prisma"
import { requireAdmin } from "@/lib/auth/require-admin"

const TAKE = 200

export async function getDeletedAthletes() {
  await requireAdmin()
  return prisma.athlete.findMany({
    where: { deletedAt: { not: null } },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      fiscalCode: true,
      deletedAt: true,
    },
    orderBy: { deletedAt: "desc" },
    take: TAKE,
  })
}

export async function getDeletedParents() {
  await requireAdmin()
  return prisma.parent.findMany({
    where: { deletedAt: { not: null } },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      deletedAt: true,
    },
    orderBy: { deletedAt: "desc" },
    take: TAKE,
  })
}

export async function getDeletedTeachers() {
  await requireAdmin()
  return prisma.teacher.findMany({
    where: { deletedAt: { not: null } },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      deletedAt: true,
    },
    orderBy: { deletedAt: "desc" },
    take: TAKE,
  })
}

export async function getDeletedCourses() {
  await requireAdmin()
  return prisma.course.findMany({
    where: { deletedAt: { not: null } },
    select: {
      id: true,
      name: true,
      type: true,
      isActive: true,
      deletedAt: true,
    },
    orderBy: { deletedAt: "desc" },
    take: TAKE,
  })
}

export async function getDeletedExpenses() {
  await requireAdmin()
  return prisma.expense.findMany({
    where: { deletedAt: { not: null } },
    select: {
      id: true,
      type: true,
      amountCents: true,
      expenseDate: true,
      description: true,
      deletedAt: true,
    },
    orderBy: { deletedAt: "desc" },
    take: TAKE,
  })
}

export async function getDeletedMedicalCertificates() {
  await requireAdmin()
  return prisma.medicalCertificate.findMany({
    where: { deletedAt: { not: null } },
    select: {
      id: true,
      type: true,
      issueDate: true,
      expiryDate: true,
      deletedAt: true,
      athlete: {
        select: { id: true, firstName: true, lastName: true },
      },
    },
    orderBy: { deletedAt: "desc" },
    take: TAKE,
  })
}

export async function getDeletedEnrollments() {
  await requireAdmin()
  return prisma.courseEnrollment.findMany({
    where: { deletedAt: { not: null } },
    select: {
      id: true,
      enrollmentDate: true,
      withdrawalDate: true,
      deletedAt: true,
      course: { select: { name: true } },
      academicYear: { select: { label: true } },
      athlete: { select: { id: true, firstName: true, lastName: true } },
      _count: { select: { paymentSchedules: true } },
    },
    orderBy: { deletedAt: "desc" },
    take: TAKE,
  })
}

export async function getDeletedAffiliationCards() {
  await requireAdmin()
  return prisma.affiliation.findMany({
    where: { deletedAt: { not: null } },
    select: {
      id: true,
      entity: true,
      cardNumber: true,
      cardYear: true,
      expiryDate: true,
      deletedAt: true,
      athlete: {
        select: { id: true, firstName: true, lastName: true },
      },
    },
    orderBy: { deletedAt: "desc" },
    take: TAKE,
  })
}

export async function getDeletedStages() {
  await requireAdmin()
  return prisma.stage.findMany({
    where: { deletedAt: { not: null } },
    select: {
      id: true,
      title: true,
      date: true,
      deletedAt: true,
      _count: { select: { enrollments: { where: ACTIVE_PARTICIPANT } } },
    },
    orderBy: { deletedAt: "desc" },
    take: TAKE,
  })
}

export async function getDeletedShowcases() {
  await requireAdmin()
  return prisma.showcase.findMany({
    where: { deletedAt: { not: null } },
    select: {
      id: true,
      title: true,
      date: true,
      deletedAt: true,
      academicYear: { select: { id: true, label: true } },
    },
    orderBy: { deletedAt: "desc" },
    take: TAKE,
  })
}

export async function getDeletedCostumes() {
  await requireAdmin()
  return prisma.costume.findMany({
    where: { deletedAt: { not: null } },
    select: {
      id: true,
      name: true,
      costCents: true,
      deletedAt: true,
      showcase: {
        select: { id: true, title: true, deletedAt: true },
      },
    },
    orderBy: { deletedAt: "desc" },
    take: TAKE,
  })
}

export async function getCestinoCounts() {
  await requireAdmin()
  const [
    athletes,
    parents,
    teachers,
    courses,
    expenses,
    certs,
    cards,
    enrollments,
    stages,
    showcases,
    costumes,
  ] = await Promise.all([
    prisma.athlete.count({ where: { deletedAt: { not: null } } }),
    prisma.parent.count({ where: { deletedAt: { not: null } } }),
    prisma.teacher.count({ where: { deletedAt: { not: null } } }),
    prisma.course.count({ where: { deletedAt: { not: null } } }),
    prisma.expense.count({ where: { deletedAt: { not: null } } }),
    prisma.medicalCertificate.count({
      where: { deletedAt: { not: null } },
    }),
    prisma.affiliation.count({ where: { deletedAt: { not: null } } }),
    prisma.courseEnrollment.count({ where: { deletedAt: { not: null } } }),
    prisma.stage.count({ where: { deletedAt: { not: null } } }),
    prisma.showcase.count({ where: { deletedAt: { not: null } } }),
    prisma.costume.count({ where: { deletedAt: { not: null } } }),
  ])
  return {
    athletes,
    parents,
    teachers,
    courses,
    expenses,
    certs,
    cards,
    enrollments,
    stages,
    showcases,
    costumes,
  }
}
