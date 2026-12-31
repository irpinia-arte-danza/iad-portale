// ─────────────────────────────────────────────────────────────────────────
// La ricerca di una persona per nome: header e tutti gli elenchi.
//
// Una regola sola. Gli elenchi mostrano "Cognome Nome": ognuno cercava a modo
// suo la frase intera dentro il nome o dentro il cognome, e il nome copiato
// dall'elenco non trovava la riga da cui era stato copiato. Un test
// (name-search-sites.test.ts) vieta di cercare per nome senza passare di qui.
//
// Nome e cognome in qualsiasi ordine: "Rossi Maria" e "Maria Rossi" devono
// trovare la stessa persona. Ogni parola deve comparire nel nome o nel
// cognome — due parole che stanno entrambe nel solo nome vanno bene
// ("Maria Chiara"), una parola che non sta da nessuna parte esclude la riga.
//
// Accenti: "Nicolo" trova Nicolò e viceversa. Postgres li distingue senza
// l'estensione unaccent, che non abbiamo, quindi si cercano le grafie
// possibili della parola: senza accenti, e con un accento solo su ognuna
// delle vocali. Una parola con due accenti (Désirée) si trova scritta giusta
// o scrivendone un pezzo. Lo stesso vale per l'apostrofo: l'iPad mette ’
// dove la tastiera del Mac mette '. Maiuscole e minuscole non contano.
// ─────────────────────────────────────────────────────────────────────────

export const MIN_SEARCH_LENGTH = 2
export const MAX_SEARCH_RESULTS = 8
// Oltre questi limiti la ricerca non cambia risultato, cambia solo il costo
// della query: ogni parola è un AND di due ILIKE
export const MAX_SEARCH_LENGTH = 60
export const MAX_SEARCH_TERMS = 5

type Contains = { contains: string; mode: "insensitive" }
type TermsWhere<Field extends string> = {
  AND: { OR: { [K in Field]?: Contains }[] }[]
}
export type NameSearchWhere = TermsWhere<"firstName" | "lastName">

const SPELLINGS: Record<string, string[]> = {
  a: ["à", "á"],
  e: ["è", "é", "ë"],
  i: ["ì", "í"],
  o: ["ò", "ó", "ö"],
  u: ["ù", "ú", "ü"],
  "'": ["’"],
}

// "Nicolò" → "Nicolo", "D’Amico" → "D'Amico"
function withoutAccents(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[’‘`]/g, "'")
}

// Per confrontare due nomi: "D’Amico Nicolò" → "d'amico nicolo"
export function normalizeName(text: string): string {
  return withoutAccents(text).toLowerCase().trim()
}

function spellingsOf(term: string): string[] {
  const base = withoutAccents(term)
  const out = new Set([base, term.normalize("NFC")])
  for (let i = 0; i < base.length; i++) {
    for (const letter of SPELLINGS[base[i].toLowerCase()] ?? []) {
      out.add(base.slice(0, i) + letter + base.slice(i + 1))
    }
  }
  return [...out]
}

// Le parole della ricerca: spazi doppi, a capo e spazi ai bordi non contano.
// Al massimo 60 caratteri e 5 parole: il resto si scarta
export function searchTerms(input: string): string[] {
  return input
    .trim()
    .slice(0, MAX_SEARCH_LENGTH)
    .split(/\s+/)
    .filter((term) => term.length > 0)
    .slice(0, MAX_SEARCH_TERMS)
}

export function isSearchable(input: string): boolean {
  return input.trim().length >= MIN_SEARCH_LENGTH
}

// Ogni parola deve comparire in almeno uno dei campi
function termsWhere<Field extends string>(
  input: string,
  fields: readonly Field[],
): TermsWhere<Field> | null {
  if (!isSearchable(input)) return null
  return {
    AND: searchTerms(input).map((term) => ({
      OR: spellingsOf(term).flatMap((contains) =>
        fields.map(
          (field) =>
            ({ [field]: { contains, mode: "insensitive" } }) as {
              [K in Field]?: Contains
            },
        ),
      ),
    })),
  }
}

// null quando non c'è abbastanza da cercare: l'header non interroga il DB,
// un elenco resta intero finché non c'è la seconda lettera
export function nameSearchWhere(input: string): NameSearchWhere | null {
  return termsWhere(input, ["firstName", "lastName"])
}

// Lo stesso per i nomi scritti in un campo solo, come quelli congelati sulle
// ricevute ("Nome Cognome")
export function frozenNameSearchWhere<Field extends string>(
  field: Field,
  input: string,
): TermsWhere<Field> | null {
  return termsWhere(input, [field])
}

// La stessa regola per gli elenchi già nel browser (iscrizione a stage e
// saggio, certificati). Vuota = passano tutte.
export function matchesName(name: string, query: string): boolean {
  const haystack = withoutAccents(name).toLowerCase()
  return searchTerms(query).every((term) =>
    haystack.includes(withoutAccents(term).toLowerCase()),
  )
}

// ── Risultati ────────────────────────────────────────────────────────────
// Di proposito senza codice fiscale, note, email e telefono: un elenco che
// compare mentre si digita non è il posto dei dati di contatto, men che meno
// di quelli di una minorenne. Il numero esce dal server solo dentro il link
// di WhatsApp, che è il motivo per cui il tasto esiste.

export type AthleteHit = {
  kind: "athlete"
  id: string
  name: string
  age: number | null
  course: string | null
  // Al massimo due: certificato (scaduto o assente) e contributi in ritardo
  certificateMissing: boolean
  overdue: boolean
}

export type ParentHit = {
  kind: "parent"
  id: string
  name: string
  // Nomi delle figlie collegate: dice subito se è il genitore giusto
  athletes: string[]
  whatsappHref: string | null
}

export type PersonHit = AthleteHit | ParentHit

// Allieve e genitori insieme, alternati a coppie: con otto Rossi allieve un
// genitore Rossi resterebbe fuori dall'elenco senza che si capisca perché
export function mergeHits(
  athletes: AthleteHit[],
  parents: ParentHit[],
  max: number = MAX_SEARCH_RESULTS,
): PersonHit[] {
  const out: PersonHit[] = []
  let a = 0
  let p = 0
  while (out.length < max && (a < athletes.length || p < parents.length)) {
    if (a < athletes.length) out.push(athletes[a++])
    if (out.length < max && p < parents.length) out.push(parents[p++])
  }
  return out
}
