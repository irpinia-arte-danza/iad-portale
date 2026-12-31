// I dati dell'allieva che servono alla tessera e alla ricevuta. Un elenco
// solo: lo usano «Da completare» nella scheda e la coda di Tessere, che
// altrimenti direbbero cose diverse della stessa persona.

export type AnagraficaFields = {
  fiscalCode: string | null
  placeOfBirth: string | null
  provinceOfBirth: string | null
  residenceStreet: string | null
  residenceCity: string | null
  residenceProvince: string | null
  residenceCap: string | null
}

const REQUIRED: { key: keyof AnagraficaFields; label: string }[] = [
  { key: "fiscalCode", label: "codice fiscale" },
  { key: "placeOfBirth", label: "luogo di nascita" },
  { key: "provinceOfBirth", label: "provincia di nascita" },
  { key: "residenceStreet", label: "via" },
  { key: "residenceCity", label: "comune di residenza" },
  { key: "residenceProvince", label: "provincia di residenza" },
  { key: "residenceCap", label: "CAP" },
]

export function isBlank(value: string | null | undefined): boolean {
  return !value || value.trim().length === 0
}

export function missingAnagrafica(person: AnagraficaFields): string[] {
  return REQUIRED.filter((f) => isBlank(person[f.key])).map((f) => f.label)
}
