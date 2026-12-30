import { describe, expect, it } from "vitest"

import { lessonBlockNotices } from "./lesson-block"

const genitore = { kind: "parent", parentId: "p" } as const
const allieva = { kind: "athlete", athleteId: "a" } as const
const persona = (over = {}) => ({
  id: "a",
  firstName: "Rebecca",
  status: "ACTIVE",
  personalDataVisible: true,
  ...over,
})
const cert = (iso: string) =>
  new Map([["a", { expiryDate: new Date(`${iso}T00:00:00.000Z`) }]])
const texts = (...args: Parameters<typeof lessonBlockNotices>) =>
  lessonBlockNotices(...args).map((n) => n.text)

describe("chi non può fare lezione", () => {
  it("certificato scaduto: nome, data e cosa fare", () => {
    expect(texts(genitore, [persona()], cert("2020-12-05"))).toEqual([
      "Rebecca non può fare lezione: certificato medico scaduto il 05/12/2020. Fai il rinnovo e portalo in segreteria.",
    ])
  })

  it("«l'08», non «il 08»", () => {
    expect(texts(genitore, [persona()], cert("2020-12-08"))[0]).toContain(
      "scaduto l'08/12/2020.",
    )
  })

  it("certificato mancante", () => {
    expect(texts(genitore, [persona()], new Map())).toEqual([
      "Rebecca non può fare lezione: manca il certificato medico. Fallo fare dal medico e portalo in segreteria.",
    ])
  })

  it("all'allieva che guarda la sua si dà del tu", () => {
    expect(texts(allieva, [persona()], new Map())[0]).toMatch(/^Non puoi fare lezione: /)
  })

  it("in regola, ritirata o figlia maggiorenne: niente riquadro", () => {
    expect(texts(genitore, [persona()], cert("2099-12-05"))).toEqual([])
    expect(texts(genitore, [persona({ status: "WITHDRAWN" })], new Map())).toEqual([])
    expect(texts(genitore, [persona({ personalDataVisible: false })], new Map())).toEqual([])
  })
})
