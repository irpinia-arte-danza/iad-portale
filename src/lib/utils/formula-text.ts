// Un testo che un foglio di calcolo leggerebbe come formula: un nome scritto
// «=…» nell'anagrafica verrebbe eseguito dal foglio del commercialista.
const FORMULA_START = /^[=+\-@\t\r]/

// «-35,00» è un importo, non una formula
const NUMBER = /^[+-]?\d+([.,]\d+)?$/

export function looksLikeFormula(value: unknown): boolean {
  return (
    typeof value === "string" && FORMULA_START.test(value) && !NUMBER.test(value)
  )
}
