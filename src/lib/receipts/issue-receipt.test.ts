import { beforeEach, describe, expect, it, vi } from "vitest"

const db = vi.hoisted(() => ({ payment: null as unknown }))
vi.mock("@/lib/prisma", () => ({
  prisma: { payment: { findFirst: async () => db.payment } },
}))
vi.mock("./receipt-pdf-store", () => ({ archiveReceiptPdf: vi.fn() }))

import {
  buildIssuePreview,
  buildReceiptSnapshot,
  type PaymentForReceipt,
} from "./issue-receipt"

const NOTE = "la madre è in difficoltà, non insistere"

const person = (firstName: string) => ({
  id: firstName,
  firstName,
  lastName: "Prova",
  email: null,
  fiscalCode: "PRVLDA80A41F546X",
  residenceStreet: "Via Roma",
  residenceNumber: "1",
  residenceCap: "83048",
  residenceCity: "Montella",
  residenceProvince: "AV",
})
const month = (id: string, dueDate: string) => ({
  id,
  feeType: "MONTHLY",
  amountCents: 4000,
  dueDate: new Date(dueDate),
  status: "PAID",
  notes: null,
  paymentId: "p",
  athleteId: null,
  courseEnrollmentId: "e",
  stageEnrollmentId: null,
  costumeAssignmentId: null,
  academicYear: { label: "2026-2027" },
  courseEnrollment: { athleteId: "a", course: { name: "Classico", monthlyFeeCents: 4000 } },
  stageEnrollment: null,
  showcaseParticipation: null,
  costumeAssignment: null,
})

function payment(over: object = {}): PaymentForReceipt {
  return {
    id: "p",
    status: "PAID",
    feeType: "MONTHLY",
    amountCents: 4000,
    paymentDate: new Date("2026-12-30"),
    method: "CASH",
    notes: NOTE,
    academicYear: { label: "2026-2027" },
    parent: null,
    athlete: {
      ...person("Lia"),
      dateOfBirth: new Date("2015-01-01"),
      parentRelations: [{ isPrimaryPayer: true, parent: person("Ada") }],
    },
    paymentSchedules: [month("dic", "2026-12-10")],
    receipt: null,
    ...over,
  } as unknown as PaymentForReceipt
}

describe("la nota interna non arriva mai sulla ricevuta", () => {
  it.each<[string, object]>([
    ["un mese", {}],
    ["due mesi", { paymentSchedules: [month("nov", "2026-11-10"), month("dic", "2026-12-10")] }],
    ["contributo di iscrizione", { feeType: "ASSOCIATION", paymentSchedules: [] }],
  ])("%s", (_, over) => {
    expect(JSON.stringify(buildReceiptSnapshot(payment(over)))).not.toContain(NOTE)
  })

  it("un mese: la causale è il mese", () => {
    expect(buildReceiptSnapshot(payment()).description).toBe(
      "Contributo mensile di dicembre 2026",
    )
  })

  it("pagamento libero: stampa la descrizione", () => {
    const free = payment({ feeType: "OTHER", paymentSchedules: [], notes: "Noleggio body" })
    expect(buildReceiptSnapshot(free).description).toBe("Noleggio body")
  })
})

describe("l'avviso sul pagante esce solo quando manca davvero", () => {
  beforeEach(() => {
    db.payment = null
  })
  const warnings = async (over: object) => {
    db.payment = payment(over)
    return (await buildIssuePreview("p"))?.warnings.join(" ")
  }

  it("genitore segnato come pagante, o indicato sul pagamento: nessun avviso", async () => {
    const ada = { ...person("Ada"), email: "ada@example.it" }
    const parentRelations = [{ isPrimaryPayer: true, parent: ada }]
    expect(await warnings({ athlete: { ...payment().athlete, parentRelations } })).toBe("")
    expect(await warnings({ parent: ada })).toBe("")
  })

  it("pagante senza email: lo dice prima, e si può emettere lo stesso", async () => {
    expect(await warnings({ parent: { ...person("Ada"), email: null } })).toBe(
      "Il pagante non ha email: la ricevuta andrà consegnata a mano o su WhatsApp.",
    )
    expect((await buildIssuePreview("p"))?.blocker).toBeNull()
  })

  it("nessuno segnato: avviso", async () => {
    const athlete = payment().athlete
    const unmarked = {
      ...athlete,
      parentRelations: athlete.parentRelations.map((r) => ({ ...r, isPrimaryPayer: false })),
    }
    expect(await warnings({ athlete: unmarked })).toContain("non indica il pagante")
  })
})
