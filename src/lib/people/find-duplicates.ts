import "server-only"

import { prisma } from "@/lib/prisma"
import { fullName } from "@/lib/utils/person-name"

import {
  athleteMatches,
  isBlocking,
  parentMatches,
  pendingDuplicates,
  type AthleteDuplicate,
  type ParentDuplicate,
} from "./duplicates"

// Chiamate solo da action che hanno già fatto requireAdmin()

type ParentInput = Parameters<typeof parentMatches>[0]
type AthleteInput = Parameters<typeof athleteMatches>[0]

export async function findParentDuplicates(
  input: ParentInput,
  {
    acceptedIds = [],
    athleteId,
  }: { acceptedIds?: readonly string[]; athleteId?: string } = {},
): Promise<ParentDuplicate[]> {
  const parents = await prisma.parent.findMany({
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
      fiscalCode: true,
      deletedAt: true,
      athleteRelations: {
        where: { athlete: { deletedAt: null } },
        select: { athleteId: true, relationship: true },
      },
    },
  })
  const found = parents.flatMap((p): ParentDuplicate[] => {
    const matches = parentMatches(input, p)
    if (matches.length === 0) return []
    return [
      {
        kind: "parent",
        id: p.id,
        name: fullName(p),
        matches,
        inTrash: p.deletedAt !== null,
        athletes: p.athleteRelations.length,
        alreadyLinked: p.athleteRelations.some((r) => r.athleteId === athleteId),
        isFather: p.athleteRelations.some((r) => r.relationship === "FATHER"),
      },
    ]
  })
  return pendingDuplicates(found, acceptedIds)
}

export async function findAthleteDuplicates(
  input: AthleteInput,
  acceptedIds: readonly string[] = [],
): Promise<AthleteDuplicate[]> {
  const athletes = await prisma.athlete.findMany({
    select: {
      id: true,
      firstName: true,
      lastName: true,
      dateOfBirth: true,
      gender: true,
      fiscalCode: true,
      deletedAt: true,
    },
  })
  const found = athletes.flatMap((a): AthleteDuplicate[] => {
    const matches = athleteMatches(input, a)
    if (matches.length === 0) return []
    return [
      {
        kind: "athlete",
        id: a.id,
        name: fullName(a),
        matches,
        inTrash: a.deletedAt !== null,
        dateOfBirth: a.dateOfBirth,
        isMale: a.gender === "M",
      },
    ]
  })
  return pendingDuplicates(found, acceptedIds)
}

// In modifica conta solo il codice fiscale di un'altra scheda: i nomi uguali
// sono già stati accettati quando la persona è stata inserita
export async function fiscalCodeOwner(
  kind: "parent" | "athlete",
  fiscalCode: string | null | undefined,
  selfId: string,
): Promise<ParentDuplicate[] | AthleteDuplicate[]> {
  if (!fiscalCode) return []
  const nobody = { firstName: "", lastName: "", fiscalCode }
  const owners =
    kind === "parent"
      ? await findParentDuplicates(nobody)
      : await findAthleteDuplicates({ ...nobody, dateOfBirth: new Date(0) })
  return owners.filter((d) => isBlocking(d) && d.id !== selfId) as
    | ParentDuplicate[]
    | AthleteDuplicate[]
}
