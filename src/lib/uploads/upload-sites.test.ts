import { readFileSync } from "node:fs"
import path from "node:path"

import { describe, expect, it } from "vitest"

// Le reti di sicurezza dei caricamenti che si vedono solo nel sorgente. Che
// ogni caricamento passi da callAction lo controlla
// src/lib/actions/call-sites.test.ts, come per tutte le altre server action.
function source(file: string): string {
  return readFileSync(path.join(process.cwd(), file), "utf8")
}

describe("caricamenti", () => {
  it("le foto si riducono anche nella nuova allieva", () => {
    expect(
      source("src/app/(admin)/admin/athletes/_components/new-athlete-certificate-fields.tsx"),
    ).toContain("await prepareCertificateFile(picked)")
  })

  it("next.config alza il corpo delle server action a 5 MB", () => {
    expect(source("next.config.ts")).toMatch(/bodySizeLimit:\s*"5mb"/)
  })
})
