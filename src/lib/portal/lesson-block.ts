import type { PortalScope } from "@/lib/auth/portal-scope"
import { classifyCert } from "@/lib/medical-certificates/certificate-status"
import { formatDateShortWithArticle } from "@/lib/utils/format"

// ─────────────────────────────────────────────────────────────────────────
// Chi non può fare lezione, in cima alla home: una frase per ogni allieva
// con il certificato scaduto o mancante. Solo il certificato: la tessera la
// fa la scuola, alla famiglia non si chiede. Di una figlia maggiorenne il
// genitore non legge niente (personalDataVisible, da portal-visibility), e
// chi si è ritirata non ha lezioni da fare.
// ─────────────────────────────────────────────────────────────────────────

export function lessonBlockNotices(
  scope: PortalScope,
  athletes: {
    id: string
    firstName: string
    status: string
    personalDataVisible: boolean
  }[],
  certificates: Map<string, { expiryDate: Date }>,
): { athleteId: string; text: string }[] {
  return athletes.flatMap((a) => {
    if (!a.personalDataVisible || a.status === "WITHDRAWN") return []
    const expiryDate = certificates.get(a.id)?.expiryDate ?? null
    const status = classifyCert(expiryDate)
    if (status !== "missing" && status !== "expired") return []

    const who =
      scope.kind === "athlete" ? "Non puoi" : `${a.firstName} non può`
    const why = expiryDate
      ? `certificato medico scaduto ${formatDateShortWithArticle(expiryDate)}. Fai il rinnovo e portalo in segreteria.`
      : "manca il certificato medico. Fallo fare dal medico e portalo in segreteria."
    return [{ athleteId: a.id, text: `${who} fare lezione: ${why}` }]
  })
}
