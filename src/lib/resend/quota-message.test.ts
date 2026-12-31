import { execSync } from "node:child_process"
import { readFileSync } from "node:fs"

import { describe, expect, it } from "vitest"

import { quotaMessage } from "./quota-message"

const quota = (remainingToday: number, remainingMonth = 2000) => ({
  dailyLimit: 100,
  sentToday: 100 - remainingToday,
  remainingToday,
  remainingMonth,
})

describe("quotaMessage", () => {
  it("ci stanno tutte: nessun messaggio", () => {
    expect(quotaMessage(5, quota(5))).toBeNull()
  })

  it("12 email con 5 rimaste: si ferma e dice i due numeri", () => {
    expect(quotaMessage(12, quota(5))).toBe(
      "Oggi restano 5 email da mandare e qui ne servono 12: non è partito niente. Scegline meno o riprova domani.",
    )
  })

  it("limite raggiunto, mese quasi finito, gruppo troppo grande per un giorno", () => {
    expect(quotaMessage(1, quota(0))).toContain("il limite è raggiunto")
    expect(quotaMessage(12, quota(80, 3))).toContain("Questo mese restano 3 email")
    expect(quotaMessage(12, quota(5), false)).toMatch(/niente\. Riprova domani\.$/)
    expect(quotaMessage(120, quota(100))).toContain("al massimo 100")
  })
})

describe("controllo unico", () => {
  // Chi manda un'email passa dal controllo, tranne quelle che non vanno mai
  // fermate da una stima nostra
  const EXEMPT = [
    "src/lib/auth/password-changed-email.ts",
    "src/lib/auth/security-notice-email.ts",
    "src/app/api/cron/academic-year-rollover/route.ts",
  ]
  const senders = execSync('grep -rlE "await send(Batch|Email)\\(" src --include=*.ts', {
    encoding: "utf-8",
  })
    .trim()
    .split("\n")
    .filter((file) => !file.endsWith(".test.ts") && !EXEMPT.includes(file))

  it.each(senders)("%s", (file) => {
    expect(readFileSync(file, "utf-8")).toContain("await emailQuotaBlock(")
  })
})
