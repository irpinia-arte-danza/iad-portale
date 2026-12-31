import "server-only"

import { headers } from "next/headers"

import { type LoginAttemptKind } from "@prisma/client"

import { prisma } from "@/lib/prisma"

import { normalizeEmail } from "./access-status-types"

// ─────────────────────────────────────────────────────────────────────────
// Tentativi di accesso: il limite lo mette il portale, non solo Supabase.
//
// Tre contatori, tutti su WINDOW_MINUTES e con lo stesso blocco di
// BLOCK_MINUTES (LOGIN_LIMITS):
//  - stessa email dallo stesso IP: stretto. È chi sbaglia davvero;
//  - stessa email da qualunque IP: più alto. Con il limite stretto bastava
//    che un estraneo sbagliasse cinque volte sull'email dell'admin per
//    lasciarlo fuori dal suo dispositivo;
//  - stesso IP con qualunque email: il più alto. Una sala con un solo Wi-Fi
//    è un IP solo per tutti i genitori.
//
// Contano solo gli errori dopo l'ultimo accesso riuscito di quella email
// (per i contatori con l'IP: riuscito da quell'IP). Entrare con un account
// proprio non cancella dal contatore dell'IP gli errori fatti sulle email
// degli altri. Per un admin «riuscito» è l'accesso completo, secondo fattore
// compreso: lo scrive verifica-2fa, non il login con la password.
//
// Per «Password dimenticata» si conta per IP ogni richiesta, anche con email
// inesistente: altrimenti è un modo gratis per far lavorare il database.
//
// La parte che decide è pura (blockedUntil, blockFor) e testata; quella che
// legge e scrive è qui sotto. Il cron notturno cancella le righe più vecchie
// di 24 ore: è un contatore, non uno storico.
// ─────────────────────────────────────────────────────────────────────────

export const LOGIN_LIMITS = { emailAndIp: 5, email: 20, ip: 30 } as const
export const RESET_MAX_PER_IP = 5
export const LOGIN_WINDOW_MINUTES = 10
export const LOGIN_BLOCK_MINUTES = 15
export const LOGIN_ATTEMPTS_RETENTION_HOURS = 24

export const TOO_MANY_ATTEMPTS_MESSAGE = "Troppi tentativi, riprova fra 15 minuti"

/**
 * Fino a quando è bloccato chi ha questi tentativi falliti alle spalle, o
 * null. Blocco = `max` fallimenti dentro WINDOW_MINUTES; dura
 * BLOCK_MINUTES dall'ultimo del gruppo.
 */
export function blockedUntil(failureTimes: Date[], now: Date, max: number): Date | null {
  // Niente filtro «solo nel passato»: fra l'orologio del database e quello
  // di Node ci può essere qualche millisecondo, e un tentativo appena
  // registrato deve contare subito
  const times = failureTimes.map((t) => t.getTime()).sort((a, b) => a - b)
  const window = LOGIN_WINDOW_MINUTES * 60_000
  const block = LOGIN_BLOCK_MINUTES * 60_000
  let until: number | null = null
  for (let i = 0; i + max - 1 < times.length; i++) {
    const last = times[i + max - 1]
    if (last - times[i] <= window) {
      const candidate = last + block
      if (candidate > now.getTime() && (until === null || candidate > until)) {
        until = candidate
      }
    }
  }
  return until === null ? null : new Date(until)
}

export type AttemptRow = {
  email: string | null
  ip: string
  success: boolean
  createdAt: Date
}

/** La decisione, dai tentativi recenti di quella email e di quell'IP. */
export function blockFor(key: AttemptKey, rows: AttemptRow[], now: Date): Date | null {
  const times = (match: (r: AttemptRow) => boolean, forgivenFromAnyIp: boolean) =>
    rows
      .filter((r) => !r.success && match(r))
      .filter(
        (failure) =>
          !rows.some(
            (r) =>
              r.success &&
              r.email !== null &&
              r.email === failure.email &&
              (forgivenFromAnyIp || r.ip === failure.ip) &&
              r.createdAt >= failure.createdAt,
          ),
      )
      .map((r) => r.createdAt)

  const sameIp = (r: AttemptRow) => r.ip === key.ip
  if (key.kind === "RESET") return blockedUntil(times(sameIp, false), now, RESET_MAX_PER_IP)

  const sameEmail = (r: AttemptRow) => key.email !== null && r.email === key.email
  const blocks = [
    blockedUntil(times((r) => sameEmail(r) && sameIp(r), false), now, LOGIN_LIMITS.emailAndIp),
    blockedUntil(times(sameEmail, true), now, LOGIN_LIMITS.email),
    blockedUntil(times(sameIp, false), now, LOGIN_LIMITS.ip),
  ].filter((d): d is Date => d !== null)
  return blocks.length === 0
    ? null
    : new Date(Math.max(...blocks.map((d) => d.getTime())))
}

// L'IP del client dietro Vercel: il primo di x-forwarded-for. Senza header
// (test, chiamate interne) si conta tutto sotto "unknown".
export async function clientIp(): Promise<string> {
  const h = await headers()
  const forwarded = h.get("x-forwarded-for")
  const first = forwarded?.split(",")[0]?.trim()
  return first || h.get("x-real-ip")?.trim() || "unknown"
}

export type AttemptKey = { kind: LoginAttemptKind; email: string | null; ip: string }

// Fino a quando rifiutare (vale il blocco che dura di più)
export async function attemptsBlockedUntil(
  key: AttemptKey,
  now: Date = new Date(),
): Promise<Date | null> {
  // Abbastanza indietro da coprire finestra + blocco
  const since = new Date(
    now.getTime() - (LOGIN_WINDOW_MINUTES + LOGIN_BLOCK_MINUTES) * 60_000,
  )
  const rows = await prisma.loginAttempt.findMany({
    where: {
      kind: key.kind,
      createdAt: { gte: since },
      OR: [
        { ip: key.ip },
        ...(key.email ? [{ email: key.email }] : []),
      ],
    },
    select: { email: true, ip: true, success: true, createdAt: true },
  })
  return blockFor(key, rows, now)
}

export async function recordLoginAttempt(
  key: AttemptKey,
  success: boolean,
): Promise<void> {
  await prisma.loginAttempt.create({
    data: { kind: key.kind, email: key.email, ip: key.ip, success },
  })
}

export function attemptEmail(raw: string): string | null {
  return normalizeEmail(raw)
}

// Il cron notturno: via le righe più vecchie di 24 ore
export async function purgeOldLoginAttempts(now: Date = new Date()): Promise<number> {
  const result = await prisma.loginAttempt.deleteMany({
    where: {
      createdAt: {
        lt: new Date(now.getTime() - LOGIN_ATTEMPTS_RETENTION_HOURS * 3_600_000),
      },
    },
  })
  return result.count
}
