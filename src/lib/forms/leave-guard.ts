// ─────────────────────────────────────────────────────────────────────────
// Uscire da una pagina con modifiche non salvate.
//
// beforeunload copre solo la chiusura della scheda e il ricaricare: i link del
// portale cambiano pagina senza scaricare niente, e le modifiche sparivano in
// silenzio. Chi naviga da codice (ricerca in alto, Esci) passa da leavePage;
// i link e il tasto Indietro li ferma UnsavedChangesGuard.
// ─────────────────────────────────────────────────────────────────────────

type Ask = (proceed: () => void) => void

let ask: Ask | null = null
// Uscita già confermata: il browser non deve chiederla una seconda volta
let confirmed = false

export function confirmLeaving(): void {
  confirmed = true
}

export function isLeavingConfirmed(): boolean {
  return confirmed
}

export function registerLeaveGuard(guard: Ask): () => void {
  ask = guard
  confirmed = false
  return () => {
    if (ask === guard) ask = null
  }
}

// Subito, oppure dopo la conferma se c'è qualcosa da salvare
export function leavePage(proceed: () => void): void {
  if (ask) ask(proceed)
  else proceed()
}

type LinkLike = { href: string; target: string; download: boolean }
type ClickLike = {
  button: number
  metaKey: boolean
  ctrlKey: boolean
  shiftKey: boolean
  altKey: boolean
}

// L'indirizzo interno a cui porta il clic, o null se non si lascia la pagina:
// scheda nuova, download, stesso indirizzo, altro sito (lì c'è beforeunload)
export function leavingHref(
  link: LinkLike,
  click: ClickLike,
  currentHref: string,
): string | null {
  if (click.button !== 0 || click.metaKey || click.ctrlKey) return null
  if (click.shiftKey || click.altKey || link.download) return null
  if (link.target && link.target !== "_self") return null
  const to = new URL(link.href, currentHref)
  const from = new URL(currentHref)
  if (to.origin !== from.origin) return null
  if (to.pathname === from.pathname && to.search === from.search) return null
  return `${to.pathname}${to.search}${to.hash}`
}
