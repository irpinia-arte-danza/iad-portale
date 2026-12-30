import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

// Legge la tabella glyf: numberOfContours < 0 vuol dire glifo composto
function compositeGlyphs(path: string): number {
  const b = readFileSync(path)
  const table = (tag: string) => {
    for (let i = 0; i < b.readUInt16BE(4); i++) {
      const record = 12 + i * 16
      if (b.toString("latin1", record, record + 4) === tag) {
        return b.readUInt32BE(record + 8)
      }
    }
    throw new Error(`tabella ${tag} assente`)
  }
  const [glyf, loca] = [table("glyf"), table("loca")]
  const long = b.readInt16BE(table("head") + 50) === 1
  const offset = (i: number) =>
    long ? b.readUInt32BE(loca + i * 4) : b.readUInt16BE(loca + i * 2) * 2
  let composite = 0
  for (let i = 0; i < b.readUInt16BE(table("maxp") + 4); i++) {
    if (offset(i + 1) > offset(i) && b.readInt16BE(glyf + offset(i)) < 0) composite++
  }
  return composite
}

describe("font dei PDF", () => {
  // Con i glifi composti una lettera può sparire dal testo dei PDF successivi
  it.each(["Regular", "Bold"])("Geist-%s non ha glifi composti", (name) => {
    expect(compositeGlyphs(`public/fonts/Geist-${name}.ttf`)).toBe(0)
  })
})
