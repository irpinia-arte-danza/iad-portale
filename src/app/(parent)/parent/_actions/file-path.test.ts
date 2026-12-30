import { describe, expect, it, vi } from "vitest"

// Alla pagina del genitore arriva solo se la tessera ha un PDF, mai dove sta.
// Del certificato nemmeno quello: solo la scadenza.

type Args = { select: Record<string, boolean> }
const rows = [
  { id: "1", athleteId: "a1", expiryDate: new Date(), filePath: "a1/segreto.pdf" },
  { id: "2", athleteId: "a2", expiryDate: new Date(), filePath: null },
]
const certificates = vi.fn(async (args: Args) => (args ? [] : []))
vi.mock("@/lib/prisma", () => ({
  prisma: {
    affiliation: { findMany: async () => rows },
    medicalCertificate: { findMany: (args: Args) => certificates(args) },
  },
}))

const { getMyAthleteCards, getMyAthleteCertificates } = await import("./queries")
const scope = { kind: "parent", parentId: "p1" } as const

describe("file nell'area genitori", () => {
  it("tessere: hasFile al posto del percorso", async () => {
    const byAthlete = await getMyAthleteCards(scope)
    expect(byAthlete.get("a1")).toMatchObject({ hasFile: true })
    expect(byAthlete.get("a2")).toMatchObject({ hasFile: false })
    expect(JSON.stringify([...byAthlete.values()])).not.toMatch(/filePath|segreto/)
  })

  it("certificati: dal database esce solo la scadenza", async () => {
    await getMyAthleteCertificates(scope)
    expect(Object.keys(certificates.mock.calls[0][0].select).sort()).toEqual([
      "athleteId",
      "expiryDate",
      "id",
    ])
  })
})
