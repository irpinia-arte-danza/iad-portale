import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"

import { describe, expect, it } from "vitest"

// Due regole che si vedono solo nel sorgente: un file si apre con un link
// vero (Safari su iPad blocca window.open dopo un'attesa), e il percorso
// nello Storage non esce dal server verso famiglie, insegnanti e referente.

const SRC = path.resolve(__dirname, "../..")
const files = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
  .map((f) => ({ f, text: readFileSync(path.join(SRC, f), "utf8") }))

describe("apertura dei file", () => {
  it("nessun window.open", () => {
    const calls = files.filter(({ text }) => /window\.open\(/.test(text)).map(({ f }) => f)
    expect(calls).toEqual([])
  })

  it("nessun componente di genitori, insegnanti e referente conosce filePath", () => {
    const leaks = files
      .filter(({ f }) => /^app\/\((parent|teacher|card-manager)\)\/.*\.tsx$/.test(f))
      .filter(({ text }) => text.includes("filePath"))
      .map(({ f }) => f)
    expect(leaks).toEqual([])
  })
})
