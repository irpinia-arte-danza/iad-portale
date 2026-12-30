import { readFileSync } from "node:fs"
import path from "node:path"

import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import {
  EMPTY_NEW_ATHLETE_CERTIFICATE,
  type CertificateFileState,
} from "@/lib/medical-certificates/new-athlete-certificate"

import { NewAthleteCertificateFields } from "./new-athlete-certificate-fields"

const render = (fileState: CertificateFileState) =>
  renderToStaticMarkup(
    <NewAthleteCertificateFields
      value={EMPTY_NEW_ATHLETE_CERTIFICATE}
      onChange={() => {}}
      fileState={fileState}
      onFileStateChange={() => {}}
      error={null}
    />,
  )

describe("foto del certificato nella nuova allieva", () => {
  it("mentre si prepara lo dice, e non se ne sceglie un'altra", () => {
    const html = render({ kind: "preparing" })
    expect(html).toContain("Preparo la foto…")
    expect(html).toMatch(/type="file"[^>]*disabled|disabled[^>]*type="file"/)
  })

  it("rifiutata: il motivo e la strada per continuare senza", () => {
    const html = render({ kind: "rejected", error: "Foto illeggibile." })
    expect(html).toContain("Foto illeggibile.")
    expect(html).toContain("Continua senza file")
  })

  it("«Salva» è spento finché il file non è a posto", () => {
    const form = readFileSync(path.join(__dirname, "athlete-form.tsx"), "utf8")
    expect(form).toContain('disabled={isPending || certificateFile.kind !== "ok"}')
    expect(form).toContain('if (certificateFile.kind !== "ok") return')
  })
})
