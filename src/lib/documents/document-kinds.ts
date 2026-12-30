// I file privati che si aprono da /documenti/[kind]/[id]. Le ricevute hanno
// la loro route (/ricevute/[id]), il referente tessere la sua
// (/tessere/pdf/[id], che vale solo per la sua lista).
export const DOCUMENT_KINDS = ["certificati", "consensi", "tessere"] as const

export type DocumentKind = (typeof DOCUMENT_KINDS)[number]

export function isDocumentKind(value: string): value is DocumentKind {
  return (DOCUMENT_KINDS as readonly string[]).includes(value)
}

export function documentHref(kind: DocumentKind, id: string): string {
  return `/documenti/${kind}/${id}`
}
