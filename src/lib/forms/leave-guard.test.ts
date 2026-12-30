import { describe, expect, it, vi } from "vitest"

import {
  confirmLeaving,
  isLeavingConfirmed,
  leavePage,
  leavingHref,
  registerLeaveGuard,
} from "./leave-guard"

const HERE = "https://area.example.it/admin/settings?tab=ricevute"
const click = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false }
const link = (href: string, over = {}) => ({ href, target: "", download: false, ...over })

describe("leavingHref", () => {
  it("un link del portale lascia la pagina", () => {
    expect(leavingHref(link("/admin/athletes?stato=in-prova"), click, HERE)).toBe(
      "/admin/athletes?stato=in-prova",
    )
  })
  it.each([
    ["scheda nuova", link("/admin/athletes", { target: "_blank" }), click],
    ["download", link("/ricevute/1", { download: true }), click],
    ["cmd-clic", link("/admin/athletes"), { ...click, metaKey: true }],
    ["stessa pagina", link("/admin/settings?tab=ricevute#sotto"), click],
    ["altro sito", link("https://wa.me/39"), click],
  ])("%s: no", (_, l, c) => {
    expect(leavingHref(l, c, HERE)).toBeNull()
  })
})

describe("leavePage", () => {
  it("senza modifiche va subito; con modifiche decide la conferma", () => {
    const go = vi.fn()
    leavePage(go)
    expect(go).toHaveBeenCalledTimes(1)

    let confirm: (() => void) | undefined
    const off = registerLeaveGuard((proceed) => (confirm = proceed))
    leavePage(go)
    expect(go).toHaveBeenCalledTimes(1)
    confirm?.()
    expect(go).toHaveBeenCalledTimes(2)

    off()
    leavePage(go)
    expect(go).toHaveBeenCalledTimes(3)
  })

  it("la conferma vale per quell'uscita, non per le modifiche dopo", () => {
    confirmLeaving()
    expect(isLeavingConfirmed()).toBe(true)
    registerLeaveGuard(() => {})()
    expect(isLeavingConfirmed()).toBe(false)
  })
})
