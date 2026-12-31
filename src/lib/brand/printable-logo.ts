// I PDF (@react-pdf/renderer) stampano solo PNG e JPEG: un WebP o un SVG si
// vede nel portale e manca nelle ricevute. Il formato si legge dal nome del
// file, che storage-brand.ts scrive in base al contenuto.

export const LOGO_MIME_TYPES = ["image/png", "image/jpeg"] as const
export const LOGO_FORMATS = "PNG o JPEG"

const PRINTABLE = ["png", "jpg", "jpeg"]

function extension(url: string): string {
  const file = url.split(/[?#]/)[0].split("/").at(-1) ?? ""
  return file.includes(".") ? (file.split(".").at(-1) ?? "").toLowerCase() : ""
}

/** Il logo se i PDF lo sanno stampare, altrimenti null. */
export function printableLogoUrl(url: string | null | undefined): string | null {
  return url && PRINTABLE.includes(extension(url)) ? url : null
}

/** L'avviso per Impostazioni, o null se il logo va bene (o non c'è). */
export function unprintableLogoWarning(url: string | null): string | null {
  if (!url || printableLogoUrl(url)) return null
  const format = extension(url).toUpperCase()
  return `Questo logo${format ? ` è un ${format} e` : ""} non si può stampare: nelle ricevute e negli altri PDF al suo posto c'è la scritta «IAD». Carica un ${LOGO_FORMATS}.`
}
