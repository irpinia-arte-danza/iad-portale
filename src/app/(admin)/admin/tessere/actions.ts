"use server"

import { randomUUID } from "node:crypto"

import { revalidatePath } from "next/cache"

import { AffiliationEntity, AffiliationStatus, Prisma } from "@prisma/client"

import { prisma } from "@/lib/prisma"
import { requireAdmin } from "@/lib/auth/require-admin"
import { requireCardUploader } from "@/lib/auth/require-card-manager"
import { activeCardsData, matchCandidatesData } from "@/lib/cards/import-data"
import { cardFileError, CARD_MAX_FILES_PER_BATCH } from "@/lib/affiliations/file-rules"
import type { ExistingCard } from "@/lib/affiliations/import-plan"
import {
  cardHolderMismatch,
  type CardHolderMismatch,
} from "@/lib/affiliations/holder-mismatch"
import { matchAthlete, type MatchCandidate } from "@/lib/affiliations/name-match"
import {
  cardParserFor,
  type CardEntity,
  type CardParseResult,
} from "@/lib/affiliations/parsers"
import { extractPdfText } from "@/lib/pdf/extract-pdf-text"
import type { ActionResult } from "@/lib/schemas/common"
import { uuidSchema } from "@/lib/schemas/common"
import {
  AFFILIATION_CARD_BUCKET,
  uploadAffiliationCardFile,
} from "@/lib/supabase/storage-affiliation-card"
import { discardUnsavedFile } from "@/lib/supabase/remove-files"
import { detectMimeFromSignature } from "@/lib/utils/file-signature"

import { logError } from "@/lib/logging/log-error"
import { GENERIC_ERROR_MESSAGE, userFacingText } from "@/lib/errors"

const TESSERE_PATH = "/admin/tessere"

function revalidateCards(athleteId?: string) {
  revalidatePath(TESSERE_PATH)
  // La pagina del referente tessere mostra la stessa coda
  revalidatePath("/tessere")
  revalidatePath("/admin/athletes")
  if (athleteId) revalidatePath(`/admin/athletes/${athleteId}`)
}

function mapPrismaError(error: unknown): string {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      return "Questa allieva ha già una tessera per quell'anno"
    }
    if (error.code === "P2003") return "Allieva non trovata"
    if (error.code === "P2025") return "Tessera non trovata"
  }
  logError("[tessere action] error", error)
  return GENERIC_ERROR_MESSAGE
}

function isSupportedEntity(value: unknown): value is CardEntity {
  return value === "ENDAS" || value === "CSEN"
}

function readEntity(formData: FormData): CardEntity | null {
  const raw = formData.get("entity")
  return isSupportedEntity(raw) ? raw : null
}

// Un file diventa un esito di lettura: PDF → testo → tessera. Gli errori non
// interrompono il lotto, diventano la riga scartata di quel file.
async function parseOneFile(
  entity: CardEntity,
  file: File,
): Promise<CardParseResult> {
  const fileError = cardFileError(file)
  if (fileError) return { ok: false, reason: "UNREADABLE", missing: [fileError] }

  const bytes = await file.arrayBuffer()
  if (detectMimeFromSignature(bytes) !== "application/pdf") {
    return { ok: false, reason: "UNREADABLE", missing: ["non è un PDF"] }
  }

  const text = await extractPdfText(bytes)
  if (!text.ok) {
    return {
      ok: false,
      reason: "UNREADABLE",
      missing: [
        text.reason === "EMPTY"
          ? "il PDF non contiene testo (è una scansione?)"
          : "il PDF non si apre",
      ],
    }
  }

  const parser = cardParserFor(entity)
  if (!parser) return { ok: false, reason: "OTHER_ENTITY" }
  return parser.parse(text.text)
}

export type ParsedFile = {
  index: number
  fileName: string
  parsed: CardParseResult
}

export type CardImportPreview = {
  files: ParsedFile[]
  athletes: MatchCandidate[]
  existingCards: ExistingCard[]
}

// Anteprima del lotto: legge i PDF e restituisce cosa c'è scritto, più quello
// che serve per abbinare. Il piano vero e proprio (chi va con chi, cosa è
// duplicato) lo costruisce il browser con `buildImportPlan`, così si aggiorna
// da solo a ogni abbinamento a mano e resta corretto anche quando i file
// vengono letti a scaglioni.
//
// NON scrive niente — né in DB né su Storage. I file tornano al server una
// seconda volta alla conferma, ed è il prezzo di questa garanzia.
export async function previewCardImport(
  formData: FormData,
): Promise<ActionResult<CardImportPreview>> {
  // Admin o referente tessere: la regola è in requireCardUploader
  await requireCardUploader()

  const entity = readEntity(formData)
  if (!entity) return { ok: false, error: "Ente non valido" }
  if (!cardParserFor(entity)) {
    return {
      ok: false,
      error: `Il PDF ${entity} non lo sappiamo ancora leggere`,
    }
  }

  const files = formData
    .getAll("files")
    .filter((f): f is File => f instanceof File)
  if (files.length === 0) return { ok: false, error: "Nessun file da leggere" }
  if (files.length > CARD_MAX_FILES_PER_BATCH) {
    return {
      ok: false,
      error: `Troppi file insieme (max ${CARD_MAX_FILES_PER_BATCH})`,
    }
  }

  // Indice di partenza: il browser manda il lotto a scaglioni, così le righe
  // restano numerate come i file scelti da Giuseppina
  const offset = Number(formData.get("offset") ?? 0)
  const startIndex = Number.isInteger(offset) && offset >= 0 ? offset : 0

  const parsed = await Promise.all(
    files.map(async (file, i) => ({
      index: startIndex + i,
      fileName: file.name,
      parsed: await parseOneFile(entity, file),
    })),
  )

  const [athletes, existingCards] = await Promise.all([
    matchCandidatesData(),
    activeCardsData(entity as AffiliationEntity),
  ])

  return { ok: true, data: { files: parsed, athletes, existingCards } }
}

export type SavedCard = {
  cardId: string
  athleteId: string
  cardNumber: string
}

// Con `mismatch` niente è stato salvato: chi carica deve confermare, e il
// file torna con confirmMismatch=1
export type CardImportResult =
  | ActionResult<SavedCard>
  | { ok: false; error: string; mismatch: CardHolderMismatch }

// Salvataggio di una tessera: il file torna al server e viene riletto da capo.
// Quello che il browser ha mostrato nell'anteprima non fa fede — i controlli
// che contano (già presente, già caricata, allieva esistente) si rifanno qui.
export async function importCardFile(
  formData: FormData,
): Promise<CardImportResult> {
  // Admin o referente tessere. userId è di chi carica davvero: finisce in
  // createdBy e nell'AuditLog
  const { userId } = await requireCardUploader()

  const entity = readEntity(formData)
  if (!entity) return { ok: false, error: "Ente non valido" }

  const file = formData.get("file")
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: "File mancante" }
  }

  const parsed = await parseOneFile(entity, file)
  if (!parsed.ok) {
    return {
      ok: false,
      error:
        parsed.reason === "OTHER_ENTITY"
          ? `Non è una tessera ${entity}`
          : `Tessera illeggibile: manca ${parsed.missing.join(", ")}`,
    }
  }
  const card = parsed.card

  // Abbinamento: quello scelto a mano vince, altrimenti si rifà il confronto
  const rawAthleteId = formData.get("athleteId")
  let athleteId: string
  if (typeof rawAthleteId === "string" && rawAthleteId.length > 0) {
    const idParsed = uuidSchema.safeParse(rawAthleteId)
    if (!idParsed.success) {
      return { ok: false, error: "Identificativo allieva non valido" }
    }
    athleteId = idParsed.data
  } else {
    if (!card.person) {
      return { ok: false, error: "Intestataria non leggibile: abbinala a mano" }
    }
    const athletes = await matchCandidatesData()
    const match = matchAthlete(card.person, athletes)
    if (match.status !== "matched") {
      return {
        ok: false,
        error:
          match.status === "ambiguous"
            ? "Più di un'allieva corrisponde: scegli tu"
            : "Nessuna allieva corrisponde: abbinala a mano",
      }
    }
    athleteId = match.athleteId
  }

  let uploadedPath: string | null = null
  try {
    const athlete = await prisma.athlete.findFirst({
      where: { id: athleteId, deletedAt: null },
      select: { id: true, firstName: true, lastName: true, dateOfBirth: true },
    })
    if (!athlete) return { ok: false, error: "Allieva non trovata" }

    const prismaEntity = entity as AffiliationEntity

    const duplicateNumber = await prisma.affiliation.findFirst({
      where: {
        deletedAt: null,
        entity: prismaEntity,
        cardNumber: card.cardNumber,
      },
      select: { id: true },
    })
    if (duplicateNumber) {
      return {
        ok: false,
        error: `La tessera n. ${card.cardNumber} è già in archivio`,
      }
    }

    const sameYear = await prisma.affiliation.findFirst({
      where: {
        deletedAt: null,
        entity: prismaEntity,
        athleteId,
        cardYear: card.cardYear,
      },
      select: { id: true },
    })
    if (sameYear) {
      return {
        ok: false,
        error: `Questa allieva ha già una tessera ${entity} per l'anno ${card.cardYear}`,
      }
    }

    // Allieva scelta da chi carica: il PDF deve essere il suo. Stesso
    // confronto del caricamento multiplo (nome tollerante, data di nascita
    // esatta); se non torna si chiede, senza salvare niente. Un PDF da cui
    // il nome non si legge passa, come prima.
    const mismatch = cardHolderMismatch(card.person, athlete)
    const confirmed = formData.get("confirmMismatch") === "1"
    if (mismatch && !confirmed) {
      return {
        ok: false,
        error: `Il file sembra di ${mismatch.fileName}, stai caricando sulla scheda di ${mismatch.athleteName}`,
        mismatch,
      }
    }

    const cardId = randomUUID()
    // Senza il PDF la tessera non serve: prima il file, poi riga e audit
    // insieme
    uploadedPath = (
      await uploadAffiliationCardFile(athleteId, cardId, await file.arrayBuffer())
    ).filePath

    await prisma.$transaction([
      prisma.affiliation.create({
        data: {
          id: cardId,
          athleteId,
          entity: prismaEntity,
          // La tessera in mano è il tesseramento confermato: il numero c'è
          status: AffiliationStatus.CONFIRMED,
          confirmedAt: new Date(),
          cardNumber: card.cardNumber,
          cardType: card.cardType,
          cardYear: card.cardYear,
          issueDate: card.issueDate,
          expiryDate: card.expiryDate,
          filePath: uploadedPath,
          createdBy: userId,
        },
      }),
      prisma.auditLog.create({
        data: {
          userId,
          action: "CARD_IMPORT",
          entityType: "Affiliation",
          entityId: cardId,
          changes: {
            athleteId,
            entity,
            cardNumber: card.cardNumber,
            cardYear: card.cardYear,
            manualMatch: typeof rawAthleteId === "string" && rawAthleteId !== "",
            // Nome diverso da quello sul PDF, confermato da chi carica
            holderMismatch: mismatch !== null,
          },
        },
      }),
    ])

    revalidateCards(athleteId)
    return {
      ok: true,
      data: {
        cardId,
        athleteId,
        cardNumber: card.cardNumber,
      },
    }
  } catch (error) {
    if (uploadedPath) {
      const filePath = uploadedPath
      await discardUnsavedFile(AFFILIATION_CARD_BUCKET, filePath, () =>
        prisma.affiliation.count({ where: { filePath } }),
      )
    }
    return { ok: false, error: userFacingText(error) ?? mapPrismaError(error) }
  }
}

export async function softDeleteCard(cardId: string): Promise<ActionResult> {
  const { userId } = await requireAdmin()

  const idParsed = uuidSchema.safeParse(cardId)
  if (!idParsed.success) {
    return { ok: false, error: "Identificativo tessera non valido" }
  }

  try {
    const existing = await prisma.affiliation.findUnique({
      where: { id: idParsed.data },
      select: { id: true, athleteId: true, deletedAt: true },
    })
    if (!existing) return { ok: false, error: "Tessera non trovata" }
    if (existing.deletedAt) return { ok: true } // idempotente

    await prisma.affiliation.update({
      where: { id: existing.id },
      data: { deletedAt: new Date() },
    })

    await prisma.auditLog.create({
      data: {
        userId,
        action: "CARD_DELETE",
        entityType: "Affiliation",
        entityId: existing.id,
        changes: { athleteId: existing.athleteId },
      },
    })

    revalidateCards(existing.athleteId)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mapPrismaError(error) }
  }
}
