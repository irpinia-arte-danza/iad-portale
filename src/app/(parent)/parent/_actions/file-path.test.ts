import { describe, expect, it, vi } from "vitest"

// Alla pagina del genitore arriva solo se c'è un file, mai dove sta

const rows = [
  { id: "1", athleteId: "a1", expiryDate: new Date(), filePath: "a1/segreto.pdf" },
  { id: "2", athleteId: "a2", expiryDate: new Date(), filePath: null },
]
vi.mock("@/lib/prisma", () => ({
  prisma: {
    affiliation: { findMany: async () => rows },
    medicalCertificate: { findMany: async () => rows },
  },
}))

const { getMyAthleteCards, getMyAthleteCertificates } = await import("./queries")

describe.each([
  ["tessere", getMyAthleteCards],
  ["certificati", getMyAthleteCertificates],
] as const)("%s dell'area genitori", (_name, query) => {
  it("hasFile al posto del percorso", async () => {
    const byAthlete = await query({ kind: "parent", parentId: "p1" })
    expect(byAthlete.get("a1")).toMatchObject({ hasFile: true })
    expect(byAthlete.get("a2")).toMatchObject({ hasFile: false })
    expect(JSON.stringify([...byAthlete.values()])).not.toMatch(/filePath|segreto/)
  })
})
