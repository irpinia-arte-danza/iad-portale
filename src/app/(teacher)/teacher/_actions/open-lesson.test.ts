import { Prisma } from "@prisma/client"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { todayDateOnly } from "@/lib/utils/date-only"

// Due insegnanti aprono insieme «Segna le presenze»: la lettura non trova
// niente per tutte e due, il vincolo unico fa passare una scrittura sola.
// Il database finto fa come Postgres: rifiuta la seconda riga con P2002.

const SCHEDULE = "00000000-0000-4000-8000-0000000000a1"
const db = vi.hoisted(() => ({
  lessons: [] as { id: string; scheduleId: string; date: Date }[],
  fail: null as Error | null,
}))

vi.mock("next/cache", () => ({ revalidatePath: () => {} }))
vi.mock("@/lib/logging/log-error", () => ({ logError: () => {} }))
vi.mock("@/lib/auth/require-teacher", () => ({
  requireTeacher: async () => ({ userId: "u", teacherId: "t" }),
}))
vi.mock("@/lib/prisma", () => ({
  prisma: {
    courseSchedule: {
      findUnique: async () => ({
        id: SCHEDULE,
        dayOfWeek: todayDateOnly().getUTCDay(),
        startTime: "17:00",
        endTime: "18:00",
        validFrom: new Date("2020-01-01"),
        validTo: null,
        courseId: "c",
      }),
    },
    teacherCourse: { findFirst: async () => ({ id: "tc" }) },
    academicYear: { findFirst: async () => ({ id: "ay" }) },
    lesson: {
      findFirst: async () => {
        const found = db.lessons[0] ?? null
        await Promise.resolve()
        return found
      },
      create: async ({ data }: { data: { scheduleId: string; date: Date } }) => {
        await Promise.resolve()
        if (db.fail) throw db.fail
        if (db.lessons.length > 0) {
          throw new Prisma.PrismaClientKnownRequestError("unique", {
            code: "P2002",
            clientVersion: "test",
          })
        }
        const row = { id: `lesson-${db.lessons.length + 1}`, ...data }
        db.lessons.push(row)
        return row
      },
    },
  },
}))

const { createOrFindTodayLesson } = await import("./sessions")

describe("aprire la lezione di oggi", () => {
  beforeEach(() => {
    db.lessons = []
    db.fail = null
  })

  it("due aperture insieme: una riga, la stessa per tutte e due", async () => {
    const results = await Promise.all([
      createOrFindTodayLesson(SCHEDULE),
      createOrFindTodayLesson(SCHEDULE),
    ])
    expect(db.lessons).toHaveLength(1)
    expect(results).toEqual([
      { ok: true, data: { lessonId: "lesson-1" } },
      { ok: true, data: { lessonId: "lesson-1" } },
    ])
  })

  it("un altro errore resta un errore", async () => {
    db.fail = new Error("connessione caduta")
    expect(await createOrFindTodayLesson(SCHEDULE)).toEqual({
      ok: false,
      error: "Errore creazione lezione",
    })
  })
})
