import { describe, expect, it } from "vitest"

import {
  corrispettiviPresetRange,
  matchCorrispettiviPreset,
} from "./corrispettivi-periods"

describe("periodi dei corrispettivi", () => {
  it.each([
    ["this-month", "2027-01-05", "2027-01-01", "2027-01-31"],
    ["last-month", "2027-01-05", "2026-12-01", "2026-12-31"],
    ["this-quarter", "2026-12-30", "2026-10-01", "2026-12-31"],
    ["this-year", "2026-12-30", "2026-01-01", "2026-12-31"],
  ] as const)("%s il %s", (preset, today, from, to) => {
    expect(corrispettiviPresetRange(preset, today)).toEqual({ from, to })
    expect(matchCorrispettiviPreset({ from, to }, today)).toBe(preset)
  })

  it("intervallo a mano: nessun tasto acceso", () => {
    expect(
      matchCorrispettiviPreset({ from: "2026-12-02", to: "2026-12-31" }, "2026-12-30"),
    ).toBeNull()
  })
})
