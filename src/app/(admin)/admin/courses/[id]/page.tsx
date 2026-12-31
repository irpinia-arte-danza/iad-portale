import Link from "next/link"
import { notFound } from "next/navigation"
import { UserX } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { isActiveEnrollment } from "@/lib/enrollments/active-enrollment"
import { prisma } from "@/lib/prisma"
import { todayDateOnly } from "@/lib/utils/date-only"
import { formatDateShort } from "@/lib/utils/format"

import { ResourceContent } from "../../_components/resource-content"
import { ResourceHeader } from "../../_components/resource-header"
import { CourseDetailHeader } from "../_components/course-detail-header"
import { CourseInfoDisplay } from "../_components/course-info-display"
import {
  getCourseById,
  listActiveTeachers,
  type CourseWithRelations,
} from "../queries"

import { SchedulesSection } from "./_components/schedules-section"

interface PageProps {
  params: Promise<{ id: string }>
}

const ATHLETE_STATUS_LABELS: Record<string, string> = {
  TRIAL: "Prova",
  ACTIVE: "Attiva",
  SUSPENDED: "Sospesa",
  WITHDRAWN: "Ritirata",
}

export default async function CourseDetailPage({ params }: PageProps) {
  const resolvedParams = await params

  const [course, currentAcademicYear, teachers] = await Promise.all([
    getCourseById(resolvedParams.id),
    prisma.academicYear.findFirst({
      where: { isCurrent: true },
      select: { label: true },
    }),
    listActiveTeachers(),
  ])

  if (!course) {
    notFound()
  }

  const enrolled = course.enrollments.filter(isActiveEnrollment)
  const others = course.enrollments.filter((e) => !isActiveEnrollment(e))

  return (
    <>
      <ResourceHeader
        breadcrumbs={[
          { label: "Corsi", href: "/admin/courses" },
          { label: course.name },
        ]}
        title={course.name}
        action={<CourseDetailHeader course={course} teachers={teachers} />}
      />
      <ResourceContent>
        <div className="flex flex-col gap-6">
          <CourseInfoDisplay
            course={course}
            currentAcademicYearLabel={currentAcademicYear?.label ?? null}
          />

          <SchedulesSection
            courseId={course.id}
            schedules={course.schedules}
            today={todayDateOnly()}
          />

          <Card>
            <CardHeader>
              <CardTitle>Iscritte</CardTitle>
              <CardDescription>
                {enrolled.length === 0
                  ? "Nessuna iscritta quest'anno"
                  : enrolled.length === 1
                    ? "1 iscritta"
                    : `${enrolled.length} iscritte`}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {enrolled.length === 0 ? (
                <div className="rounded-lg border border-dashed p-6 text-center">
                  <UserX className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
                  <p className="text-xs text-muted-foreground">
                    Nessuna allieva iscritta a questo corso.
                  </p>
                </div>
              ) : (
                <ul className="space-y-2">
                  {enrolled.map((enrollment) => (
                    <EnrollmentRow key={enrollment.id} enrollment={enrollment} />
                  ))}
                </ul>
              )}
              {/* Chi non frequenta più resta consultabile, ma fuori dal
                  conto e dall'elenco che si scorre ogni giorno */}
              {others.length > 0 ? (
                <details>
                  <summary className="flex min-h-11 cursor-pointer items-center text-sm text-muted-foreground">
                    Ritirate e anni precedenti ({others.length})
                  </summary>
                  <ul className="mt-2 space-y-2">
                    {others.map((enrollment) => (
                      <EnrollmentRow key={enrollment.id} enrollment={enrollment} />
                    ))}
                  </ul>
                </details>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </ResourceContent>
    </>
  )
}

// Una riga: il nome e quello che non è ovvio. L'anno solo se non è il
// corrente, lo stato dell'allieva solo se non è «Attiva».
function EnrollmentRow({
  enrollment,
}: {
  enrollment: CourseWithRelations["enrollments"][number]
}) {
  const { athlete, academicYear, withdrawalDate } = enrollment
  return (
    <li>
      <Link
        href={`/admin/athletes/${athlete.id}`}
        className={`flex items-center justify-between gap-3 rounded-md border p-3 hover:bg-muted/50 ${
          isActiveEnrollment(enrollment) ? "" : "opacity-60"
        }`}
      >
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-medium">
              {athlete.lastName} {athlete.firstName}
            </span>
            {academicYear.isCurrent ? null : (
              <Badge variant="secondary" className="font-mono text-xs">
                {academicYear.label}
              </Badge>
            )}
            {withdrawalDate === null && athlete.status !== "ACTIVE" ? (
              <Badge variant="outline" className="text-xs">
                {ATHLETE_STATUS_LABELS[athlete.status] ?? athlete.status}
              </Badge>
            ) : null}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Iscritta il {formatDateShort(enrollment.enrollmentDate)}
            {withdrawalDate ? ` · Ritirata il ${formatDateShort(withdrawalDate)}` : ""}
          </p>
        </div>
        {withdrawalDate ? <Badge variant="outline">Ritirata</Badge> : null}
      </Link>
    </li>
  )
}
