import { cardHolderMismatch } from "./holder-mismatch"
import { matchAthlete, type MatchCandidate } from "./name-match"
import type { CardEntity, CardParseResult, ParsedCard } from "./parsers"

// Cosa succede a ogni file del lotto. Il piano è puro e ricalcolabile: il
// server lo usa per costruire l'anteprima, il browser lo rifà da capo ogni
// volta che chi carica abbina a mano una riga, senza tornare al server.

export type CardImportOutcome =
  // Pronta da salvare. `confirmed`: il nome sul PDF è un altro, e chi carica
  // ha confermato
  | { kind: "ready"; athleteId: string; confirmed: boolean }
  // Allieva scelta a mano, ma sul PDF c'è un'altra persona: si salva solo dopo
  // la conferma
  | { kind: "different_person"; athleteId: string }
  // Nessuna allieva con quel nome e quella data di nascita
  | { kind: "not_found" }
  // Più di un'allieva: omonime con la stessa data di nascita, o nome
  // illeggibile e scelta ancora da fare
  | { kind: "ambiguous"; athleteIds: string[] }
  // Quell'allieva ha già una tessera di quell'anno
  | { kind: "already_present"; athleteId: string; sameNumber: boolean }
  // Un altro file di questo lotto è già per lei
  | { kind: "athlete_taken"; athleteId: string }
  // Quel numero di tessera è già in archivio o è già in questo lotto
  | { kind: "duplicate_number"; inBatch: boolean }
  // Non è una tessera dell'ente, o mancano i dati della tessera
  | { kind: "discarded"; reason: "OTHER_ENTITY" | "UNREADABLE"; missing: string[] }
  // Chi carica ha detto di lasciarla fuori
  | { kind: "skipped" }

export type CardImportRow = {
  // Identifica il file dentro il lotto: il nome può ripetersi, l'indice no
  index: number
  fileName: string
  card: ParsedCard | null
  outcome: CardImportOutcome
}

export type ExistingCard = {
  athleteId: string
  entity: CardEntity
  cardYear: number
  cardNumber: string | null
}

export type ImportPlanInput = {
  files: { index: number; fileName: string; parsed: CardParseResult }[]
  athletes: MatchCandidate[]
  existingCards: ExistingCard[]
  // Abbinamenti fatti a mano: indice del file → id allieva
  overrides?: Record<number, string>
  // «Nome diverso» confermato: indice → l'allieva per cui lo si è confermato.
  // Cambiando allieva la conferma di prima non vale più
  confirmed?: Record<number, string>
  // «Non caricare questo file»
  skipped?: ReadonlySet<number>
}

function yearKey(athleteId: string, entity: CardEntity, year: number): string {
  return `${athleteId}|${entity}|${year}`
}

function numberKey(entity: CardEntity, cardNumber: string): string {
  return `${entity}|${cardNumber}`
}

export function buildImportPlan(input: ImportPlanInput): CardImportRow[] {
  const {
    files,
    athletes,
    existingCards,
    overrides = {},
    confirmed = {},
    skipped,
  } = input

  const athleteById = new Map(athletes.map((a) => [a.id, a]))
  const existingByYear = new Map<string, ExistingCard>()
  const existingNumbers = new Set<string>()
  for (const card of existingCards) {
    existingByYear.set(
      yearKey(card.athleteId, card.entity, card.cardYear),
      card,
    )
    if (card.cardNumber) {
      existingNumbers.add(numberKey(card.entity, card.cardNumber))
    }
  }

  // Quello che le altre righe dello stesso lotto hanno già prenotato
  const claimedYears = new Set<string>()
  const claimedNumbers = new Set<string>()

  function outcomeOf({
    index,
    parsed,
  }: ImportPlanInput["files"][number]): CardImportOutcome {
    if (skipped?.has(index)) return { kind: "skipped" }
    if (!parsed.ok) {
      return {
        kind: "discarded",
        reason: parsed.reason,
        missing: parsed.reason === "UNREADABLE" ? parsed.missing : [],
      }
    }

    const card = parsed.card
    const nKey = numberKey(card.entity, card.cardNumber)
    if (existingNumbers.has(nKey)) {
      return { kind: "duplicate_number", inBatch: false }
    }
    if (claimedNumbers.has(nKey)) {
      return { kind: "duplicate_number", inBatch: true }
    }

    const override = overrides[index]
    const match = override
      ? ({ status: "matched", athleteId: override } as const)
      : card.person
        ? matchAthlete(card.person, athletes)
        : ({ status: "not_found" } as const)
    if (match.status === "not_found") return { kind: "not_found" }
    if (match.status === "ambiguous") {
      return { kind: "ambiguous", athleteIds: match.athleteIds }
    }

    const { athleteId } = match
    const yKey = yearKey(athleteId, card.entity, card.cardYear)
    const existing = existingByYear.get(yKey)
    if (existing) {
      return {
        kind: "already_present",
        athleteId,
        sameNumber: existing.cardNumber === card.cardNumber,
      }
    }
    if (claimedYears.has(yKey)) return { kind: "athlete_taken", athleteId }

    claimedYears.add(yKey)
    claimedNumbers.add(nKey)

    const athlete = athleteById.get(athleteId)
    const mismatch =
      override && athlete ? cardHolderMismatch(card.person, athlete) : null
    if (!mismatch) return { kind: "ready", athleteId, confirmed: false }
    return confirmed[index] === athleteId
      ? { kind: "ready", athleteId, confirmed: true }
      : { kind: "different_person", athleteId }
  }

  // Prima le righe abbinate dal nome, poi quelle scelte a mano: una scelta
  // sbagliata non deve far passare per doppione la tessera giusta. A parità
  // vince il primo file.
  const outcomes = new Map<number, CardImportOutcome>()
  const byHand = (index: number) => Boolean(overrides[index])
  for (const pass of [false, true]) {
    for (const file of files) {
      if (byHand(file.index) === pass) outcomes.set(file.index, outcomeOf(file))
    }
  }

  return files.map((file) => ({
    index: file.index,
    fileName: file.fileName,
    card: file.parsed.ok ? file.parsed.card : null,
    outcome: outcomes.get(file.index)!,
  }))
}

export function readyRows(rows: CardImportRow[]): CardImportRow[] {
  return rows.filter((r) => r.outcome.kind === "ready")
}

const REVIEW_RANK: Record<CardImportOutcome["kind"], number> = {
  not_found: 0,
  ambiguous: 1,
  different_person: 2,
  discarded: 3,
  already_present: 4,
  athlete_taken: 4,
  duplicate_number: 4,
  skipped: 5,
  ready: 6,
}

// L'ordine delle righe a schermo: in cima quelle su cui c'è da decidere. Si
// calcola sul piano SENZA le scelte fatte a mano, così una riga non scappa da
// sotto il dito appena la si sistema.
export function reviewOrder(untouched: CardImportRow[]): number[] {
  return [...untouched]
    .sort(
      (a, b) =>
        REVIEW_RANK[a.outcome.kind] - REVIEW_RANK[b.outcome.kind] ||
        a.index - b.index,
    )
    .map((r) => r.index)
}
