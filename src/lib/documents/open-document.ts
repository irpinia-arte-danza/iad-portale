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
// - genitore e allieva maggiorenne: certificati e tessere delle allieve di
//   cui vedono i dati personali (personalDataScopeWhere: di una figlia
//   maggiorenne niente). I consensi no: portano la firma dell'altro genitore
// - insegnante e referente tessere: niente da qui
// null in ogni altro caso, senza dire perché.
export async function findDocumentPath(
  account: Account,
  kind: DocumentKind,
  id: string,
): Promise<string | null> {
  const isAdmin = account.role === UserRole.ADMIN
  const scope = portalScopeOf(account)
  if (!isAdmin && !scope) return null

  if (kind === "consensi") {
    if (!isAdmin) return null
    const consent = await prisma.consent.findUnique({
      where: { id },
      select: { filePath: true },
    })
    return consent?.filePath ?? null
  }

  const where = {
    id,
    deletedAt: null,
    ...(scope
      ? { athlete: { deletedAt: null, ...personalDataScopeWhere(scope) } }
      : {}),
  }
  const row =
    kind === "certificati"
      ? await prisma.medicalCertificate.findFirst({ where, select: { filePath: true } })
      : await prisma.affiliation.findFirst({ where, select: { filePath: true } })
  return row?.filePath ?? null
}

export function signDocument(kind: DocumentKind, filePath: string): Promise<string | null> {
  return SIGN[kind](filePath)
}
