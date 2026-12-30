import { normalizeName } from "@/lib/search/person-search"

// ─────────────────────────────────────────────────────────────────────────
// «C'è già»: chi somiglia alla persona che si sta inserendo.
//
// Il confronto si fa qui e non in SQL: accenti, spazi, prefissi e nome al
// posto del cognome vanno ignorati, e le schede sono poche decine. Contano
// anche quelle nel Cestino: cercandole non si trovano, ma il loro codice
// fiscale è ancora occupato.
//
// Avviso e non divieto: due persone possono avere lo stesso nome o lo stesso
// telefono. Solo il codice fiscale non si può ripetere.
// ─────────────────────────────────────────────────────────────────────────

export type DuplicateMatch =
  | "fiscalCode"
  | "email"
  | "phone"
  | "name"
  | "nameAndBirthDate"

type DuplicateBase = {
  id: string
  name: string
  matches: DuplicateMatch[]
  inTrash: boolean
}

export type ParentDuplicate = DuplicateBase & {
  kind: "parent"
  athletes: number
  // Già collegato all'allieva da cui si sta lavorando
  alreadyLinked: boolean
  // Padre di qualcuna: cambia solo «Collega lui» / «Collega lei»
  isFather: boolean
}

export type AthleteDuplicate = DuplicateBase & {
  kind: "athlete"
  dateOfBirth: Date
  isMale: boolean
}

export type PersonDuplicate = ParentDuplicate | AthleteDuplicate

// Risposta di una action che si è fermata prima di salvare
export type DuplicatesFound = {
  ok: false
  error: string
  duplicates: PersonDuplicate[]
}

export function duplicatesFound(duplicates: PersonDuplicate[]): DuplicatesFound {
  return {
    ok: false,
    error: duplicates.map(duplicateTitle).join(" "),
    duplicates,
  }
}

type Names = { firstName: string; lastName: string }

// Le stesse parole, in qualsiasi ordine: «Rossi Maria» scritto al contrario
// è la stessa persona
function nameKey({ firstName, lastName }: Names): string {
  return normalizeName(`${firstName} ${lastName}`)
    .split(/\s+/)
    .filter(Boolean)
    .sort()
    .join(" ")
}

// «+39 333 1234567», «0039…» e «3331234567» sono lo stesso numero
export function phoneKey(phone: string | null | undefined): string {
  const digits = (phone ?? "").replace(/\D/g, "").replace(/^00/, "")
  return digits.length > 10 && digits.startsWith("39") ? digits.slice(2) : digits
}

function sameText(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  const key = (text: string | null | undefined) =>
    (text ?? "").trim().toLowerCase()
  return key(a) !== "" && key(a) === key(b)
}

type ParentIdentity = Names & {
  email?: string | null
  phone?: string | null
  fiscalCode?: string | null
}

export function parentMatches(
  input: ParentIdentity,
  existing: ParentIdentity,
): DuplicateMatch[] {
  const matches: DuplicateMatch[] = []
  if (sameText(input.fiscalCode, existing.fiscalCode)) matches.push("fiscalCode")
  if (sameText(input.email, existing.email)) matches.push("email")
  const phone = phoneKey(input.phone)
  if (phone !== "" && phone === phoneKey(existing.phone)) matches.push("phone")
  if (nameKey(input) === nameKey(existing)) matches.push("name")
  return matches
}

type AthleteIdentity = Names & {
  dateOfBirth: Date
  fiscalCode?: string | null
}

export function athleteMatches(
  input: AthleteIdentity,
  existing: AthleteIdentity,
): DuplicateMatch[] {
  const matches: DuplicateMatch[] = []
  if (sameText(input.fiscalCode, existing.fiscalCode)) matches.push("fiscalCode")
  const day = (date: Date) => date.toISOString().slice(0, 10)
  if (
    day(input.dateOfBirth) === day(existing.dateOfBirth) &&
    nameKey(input) === nameKey(existing)
  ) {
    matches.push("nameAndBirthDate")
  }
  return matches
}

// Il codice fiscale è unico nel database: «Crea lo stesso» fallirebbe
export function isBlocking(duplicate: PersonDuplicate): boolean {
  return duplicate.matches.includes("fiscalCode")
}

// Quelli da mostrare: chi è già stato visto e accettato non si richiede, a
// meno che il codice fiscale non impedisca comunque di salvare
export function pendingDuplicates<T extends PersonDuplicate>(
  duplicates: T[],
  acceptedIds: readonly string[],
): T[] {
  return duplicates
    .filter((d) => isBlocking(d) || !acceptedIds.includes(d.id))
    .sort(
      (a, b) =>
        Number(isBlocking(b)) - Number(isBlocking(a)) ||
        b.matches.length - a.matches.length ||
        a.name.localeCompare(b.name, "it"),
    )
}

// ── Testi ────────────────────────────────────────────────────────────────

function formatDay(date: Date): string {
  return new Intl.DateTimeFormat("it-IT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(date)
}

export function duplicateTitle(d: PersonDuplicate): string {
  if (d.inTrash) return `C'è già ${d.name}, ma è nel Cestino.`
  if (d.kind === "athlete") {
    return `C'è già ${d.name}, ${d.isMale ? "nato" : "nata"} il ${formatDay(d.dateOfBirth)}.`
  }
  const athletes =
    d.athletes === 0
      ? "nessuna allieva"
      : d.athletes === 1
        ? "1 allieva"
        : `${d.athletes} allieve`
  return `C'è già ${d.name}, ${athletes}.`
}

const MATCH_LABELS: Record<DuplicateMatch, string> = {
  fiscalCode: "stesso codice fiscale",
  email: "stessa email",
  phone: "stesso telefono",
  name: "stesso nome",
  nameAndBirthDate: "stesso nome e stessa data di nascita",
}

// «Stessa email e stesso telefono»: con un nome diverso, senza questa riga
// non si capisce perché compare
export function duplicateReason(d: PersonDuplicate): string {
  const text = d.matches.map((m) => MATCH_LABELS[m]).join(", ")
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`
}

export function duplicateHref(d: PersonDuplicate): string {
  const parent = d.kind === "parent"
  if (d.inTrash) return `/admin/cestino?categoria=${parent ? "parents" : "athletes"}`
  return `/admin/${parent ? "parents" : "athletes"}/${d.id}`
}
