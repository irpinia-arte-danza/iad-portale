import { describe, expect, it } from "vitest"

import { statusTone } from "@/lib/status/tone"

import {
  athleteSetupChecklist,
  type ChecklistAthlete,
  type ChecklistContext,
  type ChecklistParent,
} from "./setup-checklist"

const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`)
const OGGI = d("2026-10-05")

// Anno accademico 2026/2027: anno sociale ENDAS 2026
const ANNO: ChecklistContext = {
  currentAcademicYear: {
    id: "ay-2026",
    label: "2026-2027",
    startDate: d("2026-09-01"),
  },
  at: OGGI,
}

function madre(
  parent: Partial<ChecklistParent["parent"]> = {},
  flags: { isPrimaryPayer: boolean; isPrimaryContact: boolean } = {
    isPrimaryPayer: true,
    isPrimaryContact: true,
  },
): ChecklistParent {
  return {
    ...flags,
    parent: {
      id: "rosa",
      firstName: "Rosa",
      lastName: "Abate",
      email: "rosa@example.com",
      fiscalCode: "BTARSO80A41A509X",
      ...parent,
    },
  }
}

// Allieva a posto: tutto presente, nessun passo
function completa(overrides: Partial<ChecklistAthlete> = {}): ChecklistAthlete {
  return {
    status: "ACTIVE",
    dateOfBirth: d("2014-03-01"),
    email: null,
    linkedParents: 1,
    parents: [madre()],
    details: {
      fiscalCode: "BTABRC13L50A509X",
      placeOfBirth: "Avellino",
      provinceOfBirth: "AV",
      residenceStreet: "Via Roma",
      residenceCity: "Montella",
      residenceProvince: "AV",
      residenceCap: "83048",
    },
    enrollments: [
      { academicYearId: "ay-2026", withdrawalDate: null, deletedAt: null },
    ],
    certificates: [{ issueDate: d("2026-09-16"), expiryDate: d("2027-06-30"), createdAt: d("2026-09-16") }],
    cards: [
      {
        entity: "ENDAS",
        cardYear: 2026,
        expiryDate: d("2027-09-13"),
        createdAt: d("2026-09-16"),
      },
    ],
    consents: [{ type: "GDPR" }],
    ...overrides,
  }
}

const ids = (a: ChecklistAthlete, c: ChecklistContext = ANNO) =>
  athleteSetupChecklist(a, c).map((s) => s.id)

describe("athleteSetupChecklist", () => {
  it("allieva completa: nessun passo", () => {
    expect(ids(completa())).toEqual([])
  })

  it("minorenne senza genitore → Genitore", () => {
    expect(ids(completa({ linkedParents: 0 }))).toEqual(["guardian"])
  })

  it("anagrafica a metà → dice cosa manca; completata, il passo sparisce", () => {
    const a = completa()
    const senza = { ...a, details: { ...a.details, fiscalCode: null, residenceStreet: " " } }
    const [step, ...rest] = athleteSetupChecklist(senza, ANNO)
    expect(rest).toEqual([])
    expect(step).toMatchObject({ id: "details", label: "Completa l'anagrafica" })
    expect(step.short).toBe("Manca: codice fiscale, via")
    expect(ids(a)).toEqual([])
  })

  it("genitore che paga senza email né codice fiscale → apre la sua scheda", () => {
    const [step] = athleteSetupChecklist(
      completa({ parents: [madre({ email: "", fiscalCode: null })] }),
      ANNO,
    )
    expect(step).toMatchObject({
      id: "parentDetails",
      label: "Completa i dati di Rosa Abate",
      short: "Manca: email, codice fiscale",
      parentId: "rosa",
    })
  })

  it("paga il padre: della madre conta solo l'email, se è il contatto", () => {
    const padre = madre(
      { id: "ugo", firstName: "Ugo" },
      { isPrimaryPayer: true, isPrimaryContact: false },
    )
    const contatto = (over: Partial<ChecklistParent["parent"]>) =>
      madre(over, { isPrimaryPayer: false, isPrimaryContact: true })
    expect(ids(completa({ parents: [padre, contatto({ fiscalCode: null })] }))).toEqual([])
    const [step] = athleteSetupChecklist(
      completa({ parents: [padre, contatto({ email: null })] }),
      ANNO,
    )
    expect(step).toMatchObject({ parentId: "rosa", short: "Manca: email" })
  })

  it("nessun consenso registrato → Privacy, ambra", () => {
    const steps = athleteSetupChecklist(completa({ consents: [] }), ANNO)
    expect(steps.map((s) => s.id)).toEqual(["privacy"])
    expect(steps[0].reason).toContain("Consensi")
    expect(statusTone({ kind: "setupStep", step: "privacy" })).toBe("fix")
  })

  it("le liberatorie foto non valgono come informativa privacy", () => {
    expect(
      ids(
        completa({
          consents: [
            { type: "IMAGE_RELEASE_INTERNAL" },
            { type: "IMAGE_RELEASE_PUBLIC" },
          ],
        }),
      ),
    ).toEqual(["privacy"])
  })

  it("il passo Privacy non dipende dall'anno accademico", () => {
    expect(
      ids(completa({ consents: [] }), { currentAcademicYear: null, at: OGGI }),
    ).toEqual(["privacy"])
  })

  it("il motivo del passo Genitore dice cosa non arriva alla famiglia", () => {
    const [step] = athleteSetupChecklist(completa({ linkedParents: 0 }), ANNO)
    expect(step.reason).toContain("solleciti")
    expect(step.reason).toContain("ricevute")
  })

  it("maggiorenne senza genitori e senza email → Email", () => {
    expect(
      ids(completa({ dateOfBirth: d("2000-01-01"), linkedParents: 0 })),
    ).toEqual(["email"])
  })

  it("maggiorenne con email → nessun passo Email", () => {
    expect(
      ids(
        completa({
          dateOfBirth: d("2000-01-01"),
          linkedParents: 0,
          email: "allieva@example.it",
        }),
      ),
    ).toEqual([])
  })

  it("email di soli spazi conta come mancante", () => {
    expect(
      ids(completa({ dateOfBirth: d("2000-01-01"), linkedParents: 0, email: "   " })),
    ).toEqual(["email"])
  })

  it("compie 18 anni oggi, senza genitori né email → Email, non Genitore", () => {
    expect(
      ids(completa({ dateOfBirth: d("2008-10-05"), linkedParents: 0 })),
    ).toEqual(["email"])
  })

  it("il giorno prima dei 18 è ancora Genitore", () => {
    expect(
      ids(completa({ dateOfBirth: d("2008-10-06"), linkedParents: 0 })),
    ).toEqual(["guardian"])
  })

  it("maggiorenne CON genitori collegati e senza email: nessun passo", () => {
    expect(
      ids(completa({ dateOfBirth: d("2000-01-01"), linkedParents: 1 })),
    ).toEqual([])
  })

  it("iscrizione solo nell'anno precedente → Corso", () => {
    expect(
      ids(
        completa({
          enrollments: [
            { academicYearId: "ay-2025", withdrawalDate: null, deletedAt: null },
          ],
        }),
      ),
    ).toEqual(["course"])
  })

  it("iscrizione ritirata nell'anno corrente → nessun passo Corso", () => {
    expect(
      ids(
        completa({
          enrollments: [
            {
              academicYearId: "ay-2026",
              withdrawalDate: d("2026-10-01"),
              deletedAt: null,
            },
          ],
        }),
      ),
    ).toEqual([])
  })

  it("iscrizione annullata nell'anno corrente → Corso", () => {
    expect(
      ids(
        completa({
          enrollments: [
            {
              academicYearId: "ay-2026",
              withdrawalDate: null,
              deletedAt: d("2026-09-20"),
            },
          ],
        }),
      ),
    ).toEqual(["course"])
  })

  it("nessuna iscrizione → Corso", () => {
    expect(ids(completa({ enrollments: [] }))).toEqual(["course"])
  })

  it("certificato scaduto → Certificato", () => {
    expect(
      ids(
        completa({
          certificates: [
            { issueDate: d("2025-09-16"), expiryDate: d("2026-09-30"), createdAt: d("2025-09-16") },
          ],
        }),
      ),
    ).toEqual(["certificate"])
  })

  it("certificato in scadenza → nessun passo Certificato", () => {
    // Scade fra 10 giorni: "in scadenza", non mancante
    expect(
      ids(
        completa({
          certificates: [
            { issueDate: d("2025-09-16"), expiryDate: d("2026-10-15"), createdAt: d("2025-09-16") },
          ],
        }),
      ),
    ).toEqual([])
  })

  it("nessun certificato → Certificato, e il motivo lo dice", () => {
    const steps = athleteSetupChecklist(completa({ certificates: [] }), ANNO)
    expect(steps.map((s) => s.id)).toEqual(["certificate"])
    expect(steps[0].reason).toContain("Non ne ha uno")
  })

  it("conta il certificato emesso più di recente, non il primo in elenco", () => {
    expect(
      ids(
        completa({
          certificates: [
            { issueDate: d("2025-09-01"), expiryDate: d("2026-09-01"), createdAt: d("2025-09-01") },
            { issueDate: d("2026-09-16"), expiryDate: d("2027-06-30"), createdAt: d("2026-09-16") },
          ],
        }),
      ),
    ).toEqual([])
  })

  it("un anno scritto male, sostituito da uno scaduto: il passo c'è", () => {
    expect(
      ids(
        completa({
          certificates: [
            { issueDate: d("2025-09-01"), expiryDate: d("2036-09-01"), createdAt: d("2025-09-01") },
            { issueDate: d("2025-09-02"), expiryDate: d("2026-09-01"), createdAt: d("2025-09-02") },
          ],
        }),
      ),
    ).toEqual(["certificate"])
  })

  it("tessera dell'anno sociale precedente → Tessera", () => {
    expect(
      ids(
        completa({
          cards: [
            {
              entity: "ENDAS",
              cardYear: 2025,
              expiryDate: d("2026-09-13"),
              createdAt: d("2025-09-16"),
            },
          ],
        }),
      ),
    ).toEqual(["card"])
  })

  it("nessuna tessera → Tessera, e il motivo rimanda all'elenco per il referente", () => {
    const steps = athleteSetupChecklist(completa({ cards: [] }), ANNO)
    expect(steps.map((s) => s.id)).toEqual(["card"])
    expect(steps[0].reason).toContain("referente")
    expect(steps[0].reason).toContain("2026")
  })

  it("una tessera CSEN non copre il tesseramento ENDAS", () => {
    expect(
      ids(
        completa({
          cards: [
            {
              entity: "CSEN",
              cardYear: 2026,
              expiryDate: d("2027-09-13"),
              createdAt: d("2026-09-16"),
            },
          ],
        }),
      ),
    ).toEqual(["card"])
  })

  it("allieva WITHDRAWN → lista vuota anche se manca tutto", () => {
    expect(
      ids(
        completa({
          status: "WITHDRAWN",
          linkedParents: 0,
          enrollments: [],
          certificates: [],
          cards: [],
        }),
      ),
    ).toEqual([])
  })

  it("TRIAL è trattata come ACTIVE: i passi si mostrano", () => {
    expect(
      ids(completa({ status: "TRIAL", enrollments: [], certificates: [] })),
    ).toEqual(["course", "certificate"])
  })

  it("senza anno accademico corrente, Corso e Tessera non compaiono", () => {
    expect(
      ids(completa({ enrollments: [], cards: [] }), {
        currentAcademicYear: null,
        at: OGGI,
      }),
    ).toEqual([])
  })

  it("ordine fisso: genitore, corso, certificato, tessera", () => {
    expect(
      ids(
        completa({
          linkedParents: 0,
          enrollments: [],
          certificates: [],
          cards: [],
        }),
      ),
    ).toEqual(["guardian", "course", "certificate", "card"])
  })
})
