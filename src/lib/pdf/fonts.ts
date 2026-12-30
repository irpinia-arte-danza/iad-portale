import { Font } from "@react-pdf/renderer"

// ─────────────────────────────────────────────────────────────────────────
// Il carattere dei PDF: Geist, lo stesso del portale (licenza SIL OFL 1.1,
// public/fonts/Geist-LICENSE.txt).
//
// Helvetica, il font predefinito dei PDF, scrive solo le lettere dell'Europa
// occidentale: «Ștefan Wałęsa» usciva con dei segni al posto di Ș, ł, ę.
//
// I file stanno in public/fonts perché i PDF nascono in due posti: sul server
// si leggono da disco (next.config.ts li mette nelle funzioni), nel browser
// (scheda allieva, elenco per il tesseramento) si scaricano dal sito.
//
// I due file sono quelli del pacchetto `geist` con una differenza: le lettere
// accentate sono disegni interi, non «D + trattino». fontkit ricorda i glifi:
// una D letta la prima volta come pezzo di Đ perdeva il suo codice, e nei PDF
// dopo spariva da copia e ricerca. Aggiornando il font va rifatto
// (docs/gotchas.md §17.66); lo controlla fonts.test.ts.
//
// Gli importi e i codici restano in Courier: cifre e lettere semplici.
// ─────────────────────────────────────────────────────────────────────────

export const PDF_FONT = "Geist"
export const PDF_FONT_BOLD = "Geist-Bold"

const folder =
  typeof window === "undefined" ? `${process.cwd()}/public/fonts` : "/fonts"

Font.register({ family: PDF_FONT, src: `${folder}/Geist-Regular.ttf` })
Font.register({ family: PDF_FONT_BOLD, src: `${folder}/Geist-Bold.ttf` })
