import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import type { CardImportOutcome } from "@/lib/affiliations/import-plan"

import { CardImportRowItem, type SaveOutcome } from "./card-import-row"

const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`)
const ATHLETES = [
  { id: "g", firstName: "Giulia", lastName: "Esposito", dateOfBirth: d("2010-05-12") },
  { id: "s", firstName: "Sofia", lastName: "Russo", dateOfBirth: d("2011-03-01") },
]

function html(outcome: CardImportOutcome, chosenId?: string, saved?: SaveOutcome) {
  return renderToStaticMarkup(
    <CardImportRowItem
      row={{
        index: 0,
        fileName: "tessera.pdf",
        outcome,
        card: {
          entity: "ENDAS",
          cardNumber: "1293190",
          cardType: "Plus",
          cardYear: 2026,
          issueDate: d("2026-09-14"),
          expiryDate: d("2027-09-13"),
          person: {
            name: "GIULIA ESPOSITO",
            tokens: ["GIULIA", "ESPOSITO"],
            dateOfBirth: d("2010-05-12"),
            gender: "F",
          },
        },
      }}
      athletes={ATHLETES}
      chosenId={chosenId}
      saved={saved}
      disabled={false}
      onChoose={() => {}}
      onConfirm={() => {}}
      onSkip={() => {}}
    />,
  )
}

describe("una tessera nel controllo prima di salvare", () => {
  const outcomes: [CardImportOutcome, string | undefined][] = [
    [{ kind: "ready", athleteId: "g", confirmed: false }, undefined],
    [{ kind: "ready", athleteId: "s", confirmed: true }, "s"],
    [{ kind: "different_person", athleteId: "s" }, "s"],
    [{ kind: "not_found" }, undefined],
    [{ kind: "ambiguous", athleteIds: ["g", "s"] }, undefined],
    [{ kind: "already_present", athleteId: "s", sameNumber: false }, "s"],
    [{ kind: "athlete_taken", athleteId: "s" }, "s"],
  ]

  it.each(outcomes)("$kind: nome sul PDF, tendina e «Non caricare»", (outcome, chosen) => {
    const out = html(outcome, chosen)
    expect(out).toContain("GIULIA ESPOSITO")
    expect(out).toContain("<select")
    expect(out).toContain("Non caricare questo file")
  })

  it("scelta che non corrisponde: «Nome diverso» e conferma, mai «Abbinata»", () => {
    const out = html({ kind: "different_person", athleteId: "s" }, "s")
    expect(out).toContain("Nome diverso")
    expect(out).toContain("Confermo: è di Russo Sofia")
    expect(out).not.toContain("Abbinata")
  })

  it("salvata: resta il nome sul PDF, niente da cambiare", () => {
    const out = html(
      { kind: "ready", athleteId: "g", confirmed: false },
      undefined,
      { ok: true, athleteId: "g" },
    )
    expect(out).toContain("GIULIA ESPOSITO")
    expect(out).toContain("Salvata")
    expect(out).not.toContain("<select")
  })
})
