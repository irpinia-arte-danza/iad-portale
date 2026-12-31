import { renderToStaticMarkup } from "react-dom/server"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import { dueLabel } from "@/lib/scadenze/due-label"
import { TONE_BADGE } from "@/lib/status/tone"

import type { AthleteEnrollment } from "../queries"

vi.mock("./schedule-row-actions", () => ({ ScheduleRowActions: () => null }))

const { SchedulesSection } = await import("./schedules-section")

const NOW = new Date("2026-12-31T10:00:00Z")
const day = (iso: string) => new Date(`${iso}T00:00:00Z`)

function html(schedule: Record<string, unknown>) {
  const enrollment = {
    id: "e1",
    course: { name: "Classico 1", monthlyFeeCents: 4000 },
    paymentSchedules: [
      { id: "s1", feeType: "MONTHLY", amountCents: 4000, status: "DUE", payment: null, ...schedule },
    ],
  } as unknown as AthleteEnrollment
  return renderToStaticMarkup(
    <SchedulesSection enrollments={[enrollment]} associationSchedules={[]} reminders={{}} />,
  )
}

describe("Contributi nella scheda allieva", () => {
  beforeAll(() => void vi.useFakeTimers({ now: NOW }))
  afterAll(() => void vi.useRealTimers())

  it("in ritardo: il colore di Scadenze, mai rosso", () => {
    const dueDate = day("2026-12-10")
    const out = html({ dueDate })
    expect(dueLabel(dueDate, NOW).tone).toBe("fix")
    expect(out.split(TONE_BADGE.fix)).toHaveLength(3) // riepilogo e riga
    expect(out).not.toMatch(/[ "]bg-destructive/)
  })

  it("nessun ritardo: niente ambra", () => {
    expect(html({ dueDate: day("2027-01-07") })).not.toContain(TONE_BADGE.fix)
  })

  it("pagata: quando, come e la ricevuta con il link", () => {
    const payment = {
      paymentDate: day("2026-12-05"),
      method: "TRANSFER",
      receipt: { id: "r1", receiptNumber: "295", status: "VALID" },
    }
    const out = html({ status: "PAID", dueDate: day("2026-12-10"), payment })
    expect(out).toMatch(/il 05\/12\/2026 · (<!-- -->)?Bonifico/)
    expect(out).toContain('href="/ricevute/r1"')
    expect(out).toContain("295")
    const none = html({ status: "PAID", dueDate: day("2026-12-10"), payment: { ...payment, receipt: null } })
    expect(none).toContain("ricevuta non emessa")
  })
})
