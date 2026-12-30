import { NextResponse, type NextRequest } from "next/server"

import { AuditAction, UserRole } from "@prisma/client"

import { accountForRoute } from "@/lib/auth/route-account"
import { isDocumentKind } from "@/lib/documents/document-kinds"
import {
  DOCUMENT_ENTITY,
  findDocumentPath,
  signDocument,
} from "@/lib/documents/open-document"
import { logError } from "@/lib/logging/log-error"
import { prisma } from "@/lib/prisma"
import { messagePage } from "@/lib/receipts/message-page"
import { uuidSchema } from "@/lib/schemas/common"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type RouteParams = {
  params: Promise<{ kind: string; id: string }>
}

function backHrefFor(role: UserRole): string {
  if (role === UserRole.ADMIN) return "/admin/athletes"
  if (role === UserRole.PARENT || role === UserRole.ATHLETE) return "/parent/dashboard"
  return "/"
}

// ─────────────────────────────────────────────────────────────────────────
// «Scarica» di certificati, consensi e tessere: un link vero (<a
// target="_blank">), perché Safari su iPad blocca le finestre aperte dopo
// un'attesa. Al clic, qui: chi è (accountForRoute, con il secondo fattore per
// l'admin), se può aprire quel file (findDocumentPath), la riga di audit, il
// link firmato da cinque minuti generato adesso, e il redirect.
//
// Sta fuori da /admin e /parent perché serve a ruoli diversi e perché chi non
// ha diritto deve ricevere un 404, non essere rimandato alla sua area dal
// proxy: la stessa risposta per «non esiste» e «non è tuo».
// ─────────────────────────────────────────────────────────────────────────
export async function GET(request: NextRequest, { params }: RouteParams) {
  const access = await accountForRoute(request)
  if (!access.ok) return access.response
  const { account } = access
  const backHref = backHrefFor(account.role)

  const notFound = () =>
    messagePage({
      status: 404,
      title: "Documento non trovato",
      message: "Questo documento non è fra quelli che puoi aprire, oppure non ha un file.",
      backHref,
    })

  const { kind, id } = await params
  const idParsed = uuidSchema.safeParse(id)
  if (!isDocumentKind(kind) || !idParsed.success) return notFound()

  try {
    const filePath = await findDocumentPath(account, kind, idParsed.data)
    if (!filePath) return notFound()

    const signedUrl = await signDocument(kind, filePath)
    if (signedUrl) {
      // EXPORT con il dettaglio in changes, come /tessere/pdf. Se l'audit non
      // si scrive il file non si apre: l'apertura deve restare tracciata.
      await prisma.auditLog.create({
        data: {
          userId: account.userId,
          action: AuditAction.EXPORT,
          entityType: DOCUMENT_ENTITY[kind],
          entityId: idParsed.data,
          changes: { change: "FILE_OPEN", by: account.role },
        },
      })
      const response = NextResponse.redirect(signedUrl, 303)
      response.headers.set("Cache-Control", "private, no-store")
      return response
    }
  } catch (error) {
    logError("[documenti] apertura non riuscita", error, { kind })
  }

  return messagePage({
    status: 502,
    title: "File non disponibile",
    message: "Non è stato possibile aprire il file adesso. Riprova fra qualche minuto.",
    backHref,
  })
}
