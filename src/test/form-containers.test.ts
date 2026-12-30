import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

// Regole che si perdono in silenzio: un modulo nuovo scritto «a modo suo»
// tornerebbe a sparire con un tocco sullo sfondo, o a leggere male la virgola.

const SRC = join(process.cwd(), "src")
const files = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((f) => f.endsWith(".tsx") && !f.endsWith(".test.tsx"))
  .map((f) => ({ path: f, code: readFileSync(join(SRC, f), "utf8") }))

const offenders = (test: (file: { path: string; code: string }) => boolean) =>
  files.filter(test).map((f) => f.path)

describe("contenitore dei moduli", () => {
  it("riquadri e pannelli passano da components/ui, che chiede conferma", () => {
    expect(
      offenders(
        ({ path, code }) =>
          !path.startsWith("components/ui/") &&
          path !== "components/forms/unsaved-dialog-guard.tsx" &&
          /import \{[^}]*\b(Dialog|AlertDialog)\b[^}]*\} from "radix-ui"/.test(code),
      ),
    ).toEqual([])
    for (const name of ["dialog", "sheet", "alert-dialog"]) {
      const code = readFileSync(join(SRC, `components/ui/${name}.tsx`), "utf8")
      expect(code).toContain("useUnsavedDialogGuard(")
      expect(code).toContain("<UnsavedDialogScope")
    }
  })

  it("i moduli usano Form, che dice da sé se ci sono modifiche", () => {
    expect(
      offenders(
        ({ path, code }) =>
          path !== "components/ui/form.tsx" && /<FormProvider\b/.test(code),
      ),
    ).toEqual([])
  })

  it("nessun modulo cambia riquadro girando lo schermo", () => {
    expect(
      offenders(
        ({ path, code }) =>
          path.startsWith("app/") && /useIsBelowLg|useIsMobile/.test(code),
      ),
    ).toEqual([])
  })
})

describe("campo euro", () => {
  it("gli importi passano tutti da EuroInput", () => {
    expect(
      offenders(
        ({ path, code }) =>
          path !== "components/forms/euro-input.tsx" &&
          /inputMode="decimal"|step="0\.01"|step=\{0\.5\}/.test(code),
      ),
    ).toEqual([])
  })
})
