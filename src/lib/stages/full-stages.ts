import "server-only"

import { ACTIVE_PARTICIPANT } from "@/lib/events/active-participant"
import { prisma } from "@/lib/prisma"
import { todayDateOnly } from "@/lib/utils/date-only"

// Un'allieva nel Cestino libera il suo posto allo stage: se intanto l'ha
// preso un'altra, ripristinandola le iscritte superano la capienza. Non si
// blocca niente, ma si dice.

export function overbookedNotice(
  stages: { title: string; capacity: number; enrolled: number }[],
): string | null {
  const over = stages.filter((s) => s.enrolled > s.capacity)
  if (over.length === 0) return null
  const list = over
    .map(
      (s) =>
        `«${s.title}» (${s.enrolled} iscritte per ${s.capacity} ${s.capacity === 1 ? "posto" : "posti"})`,
    )
    .join(", ")
  return over.length === 1
    ? `Lo stage ${list} era pieno: ora le iscritte superano i posti. Togline una o aumenta la capienza.`
    : `Questi stage erano pieni: ${list}. Togli qualche iscritta o aumenta la capienza.`
}

// Dopo il ripristino: gli stage ancora da fare dove è iscritta
export async function overbookedStagesOf(athleteId: string): Promise<string | null> {
  const stages = await prisma.stage.findMany({
    where: {
      deletedAt: null,
      date: { gte: todayDateOnly() },
      enrollments: { some: { athleteId } },
    },
    select: {
      title: true,
      capacity: true,
      _count: { select: { enrollments: { where: ACTIVE_PARTICIPANT } } },
    },
    orderBy: { date: "asc" },
  })
  return overbookedNotice(
    stages.map((s) => ({
      title: s.title,
      capacity: s.capacity,
      enrolled: s._count.enrollments,
    })),
  )
}
