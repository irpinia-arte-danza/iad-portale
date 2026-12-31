import type { ParentRelationship } from "@prisma/client"

import { isBlank } from "@/lib/athletes/anagrafica-fields"

// «Aggiungi figlia»: quello che una sorella ha già. Il cognome è quello
// dell'altra figlia, che spesso non è quello della madre; la residenza è la
// sua o, se manca, quella del genitore. Tutto si può correggere nel modulo.

type Residence = {
  residenceStreet: string | null
  residenceNumber: string | null
  residenceCity: string | null
  residenceProvince: string | null
  residenceCap: string | null
}

type FamilyParent = Residence & {
  lastName: string
  athleteRelations: {
    relationship: ParentRelationship
    athlete: Residence & { lastName: string; createdAt: Date }
  }[]
}

export function familyDefaults(parent: FamilyParent) {
  const [latest] = [...parent.athleteRelations].sort(
    (a, b) => b.athlete.createdAt.getTime() - a.athlete.createdAt.getTime(),
  )
  const home =
    latest && !isBlank(latest.athlete.residenceStreet) ? latest.athlete : parent
  return {
    // null = nessuna figlia da cui ricavarlo: si sceglie
    relationship: latest?.relationship ?? null,
    values: {
      lastName: latest?.athlete.lastName ?? parent.lastName,
      residenceStreet: home.residenceStreet ?? "",
      residenceNumber: home.residenceNumber ?? "",
      residenceCity: home.residenceCity ?? "",
      residenceProvince: home.residenceProvince ?? "",
      residenceCap: home.residenceCap ?? "",
    },
  }
}
