import { redirect, notFound } from "next/navigation"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  CONNECTION_ERROR_MESSAGE,
  GENERIC_ERROR_MESSAGE,
  UserFacingError,
} from "@/lib/errors"

import {
  ACTION_TIMEOUT_MS,
  callAction,
  isConnectionFailure,
  TOO_LARGE_MESSAGE,
} from "./call-action"

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {})
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const rejects = (error: unknown) => callAction(() => Promise.reject(error))
const connection = {
  ok: false,
  error: CONNECTION_ERROR_MESSAGE,
  failure: "connection",
}

describe("callAction", () => {
  it("passa l'esito della action così com'è", async () => {
    const ok = { ok: true as const, data: { id: "c1" } }
    await expect(callAction(async () => ok)).resolves.toBe(ok)
    const refused = { ok: false as const, error: "Allieva non trovata" }
    await expect(callAction(async () => refused)).resolves.toBe(refused)
  })

  it("i messaggi sono quelli concordati", () => {
    expect(CONNECTION_ERROR_MESSAGE).toBe(
      "Connessione assente o lenta. Prima di riprovare controlla se è già stato salvato.",
    )
    expect(GENERIC_ERROR_MESSAGE).toBe("Operazione non riuscita. Riprova.")
  })

  it.each([
    ["Chrome", new TypeError("Failed to fetch")],
    ["Safari", new TypeError("Load failed")],
    ["Safari, connessione persa", new TypeError("The network connection was lost.")],
    ["Firefox", new TypeError("NetworkError when attempting to fetch resource.")],
    ["risposta interrotta", new Error("Connection closed.")],
  ])("rete assente (%s): dice di controllare prima di riprovare", async (_, error) => {
    await expect(rejects(error)).resolves.toEqual(connection)
  })

  it("dopo 30 secondi smette di aspettare", async () => {
    vi.useFakeTimers()
    expect(ACTION_TIMEOUT_MS).toBe(30_000)
    let settled = false
    const pending = callAction(() => new Promise<never>(() => {}))
    void pending.then(() => {
      settled = true
    })
    await vi.advanceTimersByTimeAsync(ACTION_TIMEOUT_MS - 1)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await expect(pending).resolves.toEqual(connection)
  })

  it("errore del server: frase fissa, mai il testo tecnico", async () => {
    for (const error of [
      new Error("An unexpected response was received from the server."),
      new TypeError("Cannot read properties of undefined"),
      Object.assign(new Error("Minified React error #441"), { digest: "2010619455" }),
    ]) {
      await expect(rejects(error)).resolves.toEqual({
        ok: false,
        error: GENERIC_ERROR_MESSAGE,
        failure: "server",
      })
    }
  })

  it("UserFacingError: il messaggio vero, anche quando arriva solo il digest", async () => {
    const thrown = new UserFacingError("Il contenuto del file non è un PDF.")
    // In produzione al browser resta il digest, il testo no
    const received = Object.assign(new Error("Minified React error #441"), {
      digest: thrown.digest,
    })
    for (const error of [thrown, received]) {
      await expect(rejects(error)).resolves.toMatchObject({
        error: "Il contenuto del file non è un PDF.",
      })
    }
  })

  it.each([
    "Body exceeded 5mb limit.",
    "Request Entity Too Large",
    "413 FUNCTION_PAYLOAD_TOO_LARGE",
  ])("file troppo grande: %s", async (message) => {
    await expect(rejects(new Error(message))).resolves.toMatchObject({
      error: TOO_LARGE_MESSAGE,
    })
  })

  it("redirect() e notFound() passano: li gestisce Next", async () => {
    await expect(callAction(async () => redirect("/login"))).rejects.toMatchObject({
      digest: expect.stringContaining("NEXT_REDIRECT"),
    })
    await expect(callAction(async () => notFound())).rejects.toMatchObject({
      digest: expect.stringContaining("404"),
    })
  })
})

describe("isConnectionFailure", () => {
  it("solo quando non si sa se la action è arrivata in fondo", async () => {
    expect(isConnectionFailure(await rejects(new TypeError("Load failed")))).toBe(true)
    expect(isConnectionFailure(await rejects(new Error("x")))).toBe(false)
    expect(isConnectionFailure({ ok: false, error: "Già pagata" })).toBe(false)
    expect(isConnectionFailure(undefined)).toBe(false)
  })
})
