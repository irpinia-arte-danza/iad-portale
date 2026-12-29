import { existsSync, readFileSync } from "node:fs"
import path from "node:path"

import { renderToStaticMarkup } from "react-dom/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

let pathname = "/"
vi.mock("next/navigation", () => ({ usePathname: () => pathname }))

import { ErrorPage, NotFoundPage } from "./error-page"

const APP = path.join(process.cwd(), "src/app")

beforeEach(() => {
  pathname = "/"
})

describe("pagine di errore", () => {
  it.each(["(admin)", "(parent)", "(teacher)", "(card-manager)", "(account)", "(public)", "."])(
    "%s ha la sua error.tsx",
    (area) => {
      const file = path.join(APP, area, "error.tsx")
      expect(existsSync(file)).toBe(true)
      expect(readFileSync(file, "utf8")).toMatch(/^"use client"/)
    },
  )

  it("ci sono global-error e not-found", () => {
    expect(existsSync(path.join(APP, "global-error.tsx"))).toBe(true)
    expect(existsSync(path.join(APP, "not-found.tsx"))).toBe(true)
  })

  it.each([
    ["/admin/payments", "/admin/dashboard"],
    ["/parent/stages", "/parent/dashboard"],
    ["/teacher/courses", "/teacher/dashboard"],
    ["/tessere", "/tessere"],
    ["/login", "/"],
    ["/imposta-2fa", "/"],
  ])("da %s si torna a %s", (from, home) => {
    pathname = from
    const html = renderToStaticMarkup(<NotFoundPage />)
    expect(html).toContain(`href="${home}"`)
    expect(html).toContain("Pagina non trovata")
  })

  it("niente dettagli tecnici, e c'è «Riprova»", () => {
    const error = Object.assign(new Error("PrismaClientKnownRequestError P2002"), {
      digest: "2010619455",
    })
    const html = renderToStaticMarkup(<ErrorPage error={error} retry={() => {}} />)
    expect(html).toContain("Riprova")
    expect(html).toContain("Qualcosa non ha funzionato")
    expect(html).not.toMatch(/Prisma|P2002|2010619455/)
  })
})
