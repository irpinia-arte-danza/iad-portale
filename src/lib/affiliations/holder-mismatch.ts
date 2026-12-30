import { namesMatch, sameBirthDay, type PersonName } from "./name-match"
import type { ParsedCardPerson } from "./parsers/types"

// La tessera letta dal PDF e la scheda su cui si sta caricando non sono la
// stessa persona: i due nomi e le due date, da mostrare a chi carica.
export type CardHolderMismatch = {
  fileName: string
  fileDateOfBirth: Date
  athleteName: string
  athleteDateOfBirth: Date
}

// La stessa regola del caricamento multiplo (matchAthlete): nome tollerante
// su come è scritto, data di nascita esatta. null se coincidono, o se dal PDF
// l'intestataria non si legge: senza un nome non c'è niente da confrontare.
export function cardHolderMismatch(
  person: ParsedCardPerson | null,
  athlete: PersonName & { dateOfBirth: Date },
): CardHolderMismatch | null {
  if (!person) return null
  if (
    sameBirthDay(person.dateOfBirth, athlete.dateOfBirth) &&
    namesMatch(person.tokens, athlete)
  ) {
    return null
  }
  return {
    fileName: person.name,
    fileDateOfBirth: person.dateOfBirth,
    athleteName: `${athlete.firstName} ${athlete.lastName}`,
    athleteDateOfBirth: athlete.dateOfBirth,
  }
}
