// I periodi pronti del registro corrispettivi. Come nel Bilancio
// (src/lib/bilancio/periods.ts) le date sono stringhe "yyyy-mm-dd" e «oggi» è
// il giorno di Roma passato dalla pagina: il tasto acceso è lo stesso sul
// server e nel browser.

export type CorrispettiviPreset =
  | "this-month"
  | "last-month"
  | "this-quarter"
  | "this-year"

export const CORRISPETTIVI_PRESETS: { key: CorrispettiviPreset; label: string }[] =
  [
    { key: "this-month", label: "Questo mese" },
    { key: "last-month", label: "Mese scorso" },
    { key: "this-quarter", label: "Trimestre corrente" },
    { key: "this-year", label: "Anno corrente" },
  ]

type IsoRange = { from: string; to: string }

// Mesi interi, da startMonth per `count` mesi. Date.UTC normalizza i mesi
// fuori intervallo (−1 → dicembre dell'anno prima)
function months(year: number, startMonth: number, count: number): IsoRange {
  const iso = (monthIndex: number, day: number) =>
    new Date(Date.UTC(year, monthIndex, day)).toISOString().slice(0, 10)
  return { from: iso(startMonth, 1), to: iso(startMonth + count, 0) }
}

export function corrispettiviPresetRange(
  preset: CorrispettiviPreset,
  todayIso: string,
): IsoRange {
  const [year, month] = todayIso.split("-").map(Number)
  const current = month - 1
  switch (preset) {
    case "this-month":
      return months(year, current, 1)
    case "last-month":
      return months(year, current - 1, 1)
    case "this-quarter":
      return months(year, Math.floor(current / 3) * 3, 3)
    case "this-year":
      return months(year, 0, 12)
  }
}

// Quale tasto è acceso: null = un intervallo scelto a mano
export function matchCorrispettiviPreset(
  range: IsoRange,
  todayIso: string,
): CorrispettiviPreset | null {
  const found = CORRISPETTIVI_PRESETS.find(({ key }) => {
    const preset = corrispettiviPresetRange(key, todayIso)
    return preset.from === range.from && preset.to === range.to
  })
  return found?.key ?? null
}
