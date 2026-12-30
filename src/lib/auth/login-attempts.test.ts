import { describe, expect, it } from "vitest"

import { blockedUntil, blockFor, type AttemptKey, type AttemptRow } from "./login-attempts"

const NOW = new Date("2026-10-07T10:00:00.000Z")
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000)

describe("blockedUntil", () => {
  it("quattro falliti in dieci minuti: ancora libero", () => {
    expect(blockedUntil([4, 3, 2, 1].map(minutesAgo), NOW, 5)).toBeNull()
  })

  it("cinque falliti in dieci minuti: bloccato per 15 minuti dall'ultimo", () => {
    const until = blockedUntil([9, 7, 5, 3, 1].map(minutesAgo), NOW, 5)
    expect(until).toEqual(new Date(NOW.getTime() + 14 * 60_000))
  })

  it("cinque falliti ma spalmati su più di dieci minuti: libero", () => {
    expect(blockedUntil([30, 25, 20, 15, 1].map(minutesAgo), NOW, 5)).toBeNull()
  })

  it("il blocco scade: 5 falliti finiti 16 minuti fa non contano più", () => {
    expect(blockedUntil([25, 24, 23, 22, 16].map(minutesAgo), NOW, 5)).toBeNull()
    // …15 minuti meno un secondo fa, invece, sì (i cinque stanno in 9 minuti)
    const until = blockedUntil(
      [24, 23, 22, 21].map(minutesAgo).concat(new Date(NOW.getTime() - 15 * 60_000 + 1000)),
      NOW,
      5,
    )
    expect(until).toEqual(new Date(NOW.getTime() + 1000))
  })

  it("il sesto tentativo durante il blocco allunga il blocco", () => {
    const until = blockedUntil([6, 5, 4, 3, 2, 0].map(minutesAgo), NOW, 5)
    expect(until).toEqual(new Date(NOW.getTime() + 15 * 60_000))
  })

  it("l'ordine di arrivo non conta", () => {
    expect(blockedUntil([1, 9, 3, 7, 5].map(minutesAgo), NOW, 5)).toEqual(
      new Date(NOW.getTime() + 14 * 60_000),
    )
  })
})

describe("blockFor: tre contatori, e solo gli errori dopo l'ultimo accesso riuscito", () => {
  const ADMIN = "admin@prova.local"
  const HOME = "10.0.0.1"
  const key: AttemptKey = { kind: "LOGIN", email: ADMIN, ip: HOME }
  const row = (m: number, over: Partial<AttemptRow> = {}): AttemptRow => ({
    email: ADMIN,
    ip: HOME,
    success: false,
    createdAt: minutesAgo(m),
    ...over,
  })
  const times = (n: number, over: (i: number) => Partial<AttemptRow> = () => ({})) =>
    Array.from({ length: n }, (_, i) => row(1 + i / 10, over(i)))

  it("cinque errori altrui sull'email dell'admin, da un altro IP: lui entra, l'altro no", () => {
    const rows = times(5, () => ({ ip: "10.9.9.9" }))
    expect(blockFor(key, rows, NOW)).toBeNull()
    expect(blockFor({ ...key, ip: "10.9.9.9" }, rows, NOW)).not.toBeNull()
  })

  it("cinque errori suoi dal suo IP: bloccato", () => {
    expect(blockFor(key, times(4), NOW)).toBeNull()
    expect(blockFor(key, times(5), NOW)).not.toBeNull()
  })

  it("quattro errori, accesso riuscito, altri quattro: libero", () => {
    const rows = [
      ...times(4, (i) => ({ createdAt: minutesAgo(8 - i / 10) })),
      row(5, { success: true }),
      ...times(4),
    ]
    expect(blockFor(key, rows, NOW)).toBeNull()
    expect(blockFor(key, [...rows, row(0)], NOW)).not.toBeNull()
  })

  it("sulla sola email, da tanti IP: venti", () => {
    const spread = (n: number) => times(n, (i) => ({ ip: `10.1.0.${i}` }))
    expect(blockFor(key, spread(19), NOW)).toBeNull()
    expect(blockFor(key, spread(20), NOW)).not.toBeNull()
  })

  it("sul solo IP, con tante email: trenta", () => {
    const spread = (n: number) => times(n, (i) => ({ email: `g${i}@prova.local` }))
    expect(blockFor(key, spread(29), NOW)).toBeNull()
    expect(blockFor(key, spread(30), NOW)).not.toBeNull()
  })

  it("entrare con un account proprio non azzera gli errori sulle email degli altri", () => {
    const rows = [
      ...times(30, (i) => ({ email: `g${i}@prova.local` })),
      row(0, { email: "mio@prova.local", success: true }),
    ]
    expect(blockFor(key, rows, NOW)).not.toBeNull()
  })

  it("password dimenticata: cinque richieste per IP", () => {
    const reset: AttemptKey = { kind: "RESET", email: null, ip: HOME }
    expect(blockFor(reset, times(4, () => ({ email: null })), NOW)).toBeNull()
    expect(blockFor(reset, times(5, () => ({ email: null })), NOW)).not.toBeNull()
  })
})
