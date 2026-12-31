import { describe, expect, it } from "vitest"

import { printableLogoUrl, unprintableLogoWarning } from "./printable-logo"

const url = (file: string) => `https://x.supabase.co/storage/v1/object/public/brand/${file}`

describe("logo stampabile nei PDF", () => {
  it.each(["logo-light-1.png", "logo-light-1.jpg", "LOGO.JPEG", "logo.png?v=2"])("%s sì", (f) => {
    expect(printableLogoUrl(url(f))).toBe(url(f))
    expect(unprintableLogoWarning(url(f))).toBeNull()
  })

  it.each([
    ["logo-light-1.webp", "è un WEBP"],
    ["logo-svg-1.svg", "è un SVG"],
    ["logo", "non si può stampare"],
  ])("%s no, e Impostazioni lo dice", (f, words) => {
    expect(printableLogoUrl(url(f))).toBeNull()
    expect(unprintableLogoWarning(url(f))).toContain(words)
  })

  it("senza logo nessun avviso", () => {
    expect(printableLogoUrl(null)).toBeNull()
    expect(unprintableLogoWarning(null)).toBeNull()
  })
})
