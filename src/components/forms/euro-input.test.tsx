import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { EuroInput } from "./euro-input"

const render = (value: number | undefined, blankZero = false) =>
  renderToStaticMarkup(
    <EuroInput value={value} blankZero={blankZero} onValueChange={() => {}} />,
  )

describe("EuroInput", () => {
  it("testo con tastiera decimale e due decimali", () => {
    const out = render(12.5)
    expect(out).toContain('type="text"')
    expect(out).toContain('inputMode="decimal"')
    expect(out).toContain('value="12,50"')
  })

  it("zero si vede, salvo dove vuol dire «non ancora scritto»", () => {
    expect(render(0)).toContain('value="0,00"')
    expect(render(0, true)).toContain('value=""')
    expect(render(undefined)).toContain('value=""')
  })
})
