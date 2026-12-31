import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { birthDateSchema } from "./common"
import { consentSchema } from "./consent"
import { withdrawEnrollmentSchema } from "./enrollment"

// Il limite «non nel futuro» è il giorno di Roma al momento del controllo, non
// quello in cui il server si è acceso (§17.18).

const consent = (signedOn: string) =>
  consentSchema.safeParse({
    kinds: ["GDPR"],
    alsoFor: [],
    signedOn: new Date(`${signedOn}T00:00:00.000Z`),
    signedBy: "athlete",
    notes: "",
  }).success

describe("date non nel futuro", () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it("consenso firmato oggi, server acceso da ieri: accettato", () => {
    // Gli schemi sono già caricati: qui passano i giorni
    vi.setSystemTime(new Date("2030-03-04T10:00:00Z"))
    expect(consent("2030-03-04")).toBe(true)
    vi.setSystemTime(new Date("2030-03-05T10:00:00Z"))
    expect(consent("2030-03-05")).toBe(true)
    expect(consent("2030-03-06")).toBe(false)
  })

  it("alle 00:30 di Roma il giorno nuovo vale già, anche con il server in UTC", () => {
    vi.setSystemTime(new Date("2030-07-09T22:30:00Z"))
    expect(consent("2030-07-10")).toBe(true)
    expect(consent("2030-07-11")).toBe(false)
    const born = new Date("2030-07-10T00:00:00.000Z")
    expect(birthDateSchema.safeParse(born).success).toBe(true)
    expect(withdrawEnrollmentSchema.shape.withdrawalDate.safeParse(born).success).toBe(true)
  })

  it("nessuno schema fissa un limite di data quando si carica", () => {
    const frozen = readdirSync(__dirname)
      .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
      .filter((f) =>
        /\.(max|min)\(\s*(new Date|endOf|startOf|today)/.test(
          readFileSync(join(__dirname, f), "utf8"),
        ),
      )
    expect(frozen).toEqual([])
  })
})
