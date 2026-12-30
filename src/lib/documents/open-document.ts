import "server-only"

import { UserRole } from "@prisma/client"

import type { AccountState } from "@/lib/auth/account-state"
import { portalScopeOf } from "@/lib/auth/portal-scope"
import { personalDataScopeWhere } from "@/lib/auth/portal-visibility"
import { prisma } from "@/lib/prisma"
import { getAffiliationCardSignedUrl } from "@/lib/supabase/storage-affiliation-card"
import { getConsentFileSignedUrl } from "@/lib/supabase/storage-consent"
import { getMedicalCertSignedUrl } from "@/lib/supabase/storage-medical-cert"

import type { DocumentKind } from "./document-kinds"

type Account = Extract<AccountState, { state: "ok" }>

export const DOCUMENT_ENTITY: Record<DocumentKind, string> = {
  certificati: "MedicalCertificate",
  consensi: "Consent",
  tessere: "Affiliation",
}

const SIGN: Record<DocumentKind, (filePath: string) => Promise<string | null>> = {
  certificati: getMedicalCertSignedUrl,
  consensi: getConsentFileSignedUrl,
  tessere: getAffiliationCardSignedUrl,
}

// Chi apre cosa:
// - admin: tutto, tranne certificati e tessere nel Cestino (il modulo di un
//   consenso cestinato si apre: serve a decidere se ripristinarlo)
// - genitore e allieva maggiorenne: solo la tessera delle allieve di cui
//   vedono i dati personali (personalDataScopeWhere: di una figlia
//   maggiorenne niente). Del certificato vedono stato e scadenza, mai il
//   file: è un dato sanitario. I consensi portano la firma dell'altro
//   genitore
// - insegnante e referente tessere: niente da qui
// null in ogni altro caso, senza dire perché.
export async function findDocumentPath(
  account: Account,
  kind: DocumentKind,
  id: string,
): Promise<string | null> {
  if (account.role === UserRole.ADMIN) {
    const row =
      kind === "consensi"
        ? await prisma.consent.findUnique({ where: { id }, select: { filePath: true } })
        : kind === "certificati"
          ? await prisma.medicalCertificate.findFirst({
              where: { id, deletedAt: null },
              select: { filePath: true },
            })
          : await prisma.affiliation.findFirst({
              where: { id, deletedAt: null },
              select: { filePath: true },
            })
    return row?.filePath ?? null
  }

  const scope = portalScopeOf(account)
  if (!scope || kind !== "tessere") return null
  const card = await prisma.affiliation.findFirst({
    where: {
      id,
      deletedAt: null,
      athlete: { deletedAt: null, ...personalDataScopeWhere(scope) },
    },
    select: { filePath: true },
  })
  return card?.filePath ?? null
}

export function signDocument(kind: DocumentKind, filePath: string): Promise<string | null> {
  return SIGN[kind](filePath)
}
