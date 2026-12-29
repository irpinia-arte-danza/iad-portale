// Link a WhatsApp Web, con il numero in formato internazionale e il testo già
// scritto. Il gestionale non invia niente: apre la chat, il messaggio lo manda
// Giuseppina. È l'unico punto che normalizza il numero: Scadenze, certificati,
// ricerca, schede di genitori e insegnanti passano tutti da qui.

// Un cellulare italiano senza prefisso ha al massimo 10 cifre
const MAX_NATIONAL_DIGITS = 10

export function whatsappNumber(phone: string | null | undefined): string | null {
  const raw = phone ?? ""
  const digits = raw.replace(/\D+/g, "")
  if (digits.length === 0) return null
  // Con + o 00 il prefisso è già scritto, qualunque sia il paese
  if (/^\D*\+/.test(raw)) return digits
  if (digits.startsWith("00")) return digits.slice(2) || null
  // Senza + né 00, "39" iniziale è il prefisso solo se il numero è troppo
  // lungo per essere nazionale: 391, 392, 393… sono anche inizi di cellulare
  if (digits.startsWith("39") && digits.length > MAX_NATIONAL_DIGITS) {
    return digits
  }
  return `39${digits}`
}

export function whatsappHref(
  phone: string | null | undefined,
  text?: string | null,
): string | null {
  const number = whatsappNumber(phone)
  if (!number) return null
  const body = text?.trim()
  // encodeURIComponent e non URLSearchParams: wa.me vuole gli spazi come %20,
  // non come "+", altrimenti nel messaggio compaiono i più
  return body
    ? `https://wa.me/${number}?text=${encodeURIComponent(body)}`
    : `https://wa.me/${number}`
}
