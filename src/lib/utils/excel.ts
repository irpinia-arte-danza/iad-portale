import * as XLSX from "xlsx"

import { looksLikeFormula } from "./formula-text"

export interface XlsxSheet {
  name: string
  headers: string[]
  rows: unknown[][]
  columnWidths?: number[]
  // Righe sopra le intestazioni di colonna (es. la quadratura)
  preamble?: unknown[][]
}

// Un testo che inizia con = + - @ (o tab/a capo) scritto a mano in Excel
// diventa una formula. Qui il tipo di cella è testo («s») e il formato è
// Testo («@»): resta com'è anche se il commercialista entra nella cella e
// preme Invio. L'apostrofo davanti non serve, e in un .xlsx si vede.
const TEXT_FORMAT = "@"

function markFormulaLikeText(ws: XLSX.WorkSheet): void {
  for (const [ref, cell] of Object.entries(ws)) {
    if (ref.startsWith("!")) continue
    if (cell.t === "s" && looksLikeFormula(cell.v)) cell.z = TEXT_FORMAT
  }
}

function buildWorkbook(sheets: XlsxSheet[]): XLSX.WorkBook {
  const wb = XLSX.utils.book_new()

  for (const sheet of sheets) {
    const data: unknown[][] = [
      ...(sheet.preamble ?? []),
      sheet.headers,
      ...sheet.rows,
    ]
    const ws = XLSX.utils.aoa_to_sheet(data)
    markFormulaLikeText(ws)

    const widths = sheet.columnWidths ?? sheet.headers.map(() => 20)
    ws["!cols"] = widths.map((wch) => ({ wch }))

    const safeName = sheet.name.slice(0, 31)
    XLSX.utils.book_append_sheet(wb, ws, safeName)
  }

  return wb
}

export function buildXlsxBuffer(sheets: XlsxSheet[]): Buffer {
  const wb = buildWorkbook(sheets)
  const out = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer
  return out
}

export function generateXLSX(sheets: XlsxSheet[], filename: string): void {
  const wb = buildWorkbook(sheets)
  XLSX.writeFile(wb, filename)
}
