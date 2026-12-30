import "server-only"

import { randomUUID } from "node:crypto"

import { createAdminClient } from "./admin-client"
import { removeStorageFiles, type StorageRemoval } from "./remove-files"
import { SIGNED_URL_TTL_SECONDS } from "./signed-url"
import {
  MEDICAL_CERT_ALLOWED_MIME,
  MEDICAL_CERT_MAX_BYTES,
} from "@/lib/medical-certificates/file-rules"
import { detectMimeFromSignature } from "@/lib/utils/file-signature"
import { UserFacingError } from "@/lib/errors"
import { tooLargeMessage } from "@/lib/uploads/upload-limits"

export const MEDICAL_CERT_BUCKET = "medical-certificates"

export const ALLOWED_MIME = MEDICAL_CERT_ALLOWED_MIME
const ALLOWED_MIME_SET = new Set<string>(ALLOWED_MIME)

const MAX_BYTES = MEDICAL_CERT_MAX_BYTES

function extForMime(mime: string): string {
  if (mime === "application/pdf") return "pdf"
  if (mime === "image/jpeg") return "jpg"
  if (mime === "image/png") return "png"
  return "bin"
}

export type UploadedMedicalCert = {
  filePath: string
}

// Upload del certificato. Path: {athleteId}/{certId}-{uuid}.{ext}: ogni
// caricamento ha un nome suo, così sostituire un file non tocca mai quello
// di prima. Lo toglie chi chiama, dopo aver salvato il nuovo percorso.
// Bucket privato (creato manualmente da admin). Non restituisce nessun link:
// il link firmato nasce al clic su "Scarica" (getMedicalCertSignedUrl) e
// vive SIGNED_URL_TTL_SECONDS.
export async function uploadMedicalCertFile(
  athleteId: string,
  certId: string,
  file: File,
): Promise<UploadedMedicalCert> {
  if (!ALLOWED_MIME_SET.has(file.type)) {
    throw new UserFacingError(
      `Formato non supportato. Ammessi: PDF, JPEG, PNG (ricevuto ${file.type})`,
    )
  }
  if (file.size > MAX_BYTES) {
    throw new UserFacingError(tooLargeMessage(file.size, MAX_BYTES))
  }

  const supabase = createAdminClient()
  const ext = extForMime(file.type)
  const filePath = `${athleteId}/${certId}-${randomUUID()}.${ext}`
  const arrayBuffer = await file.arrayBuffer()
  const signatureMime = detectMimeFromSignature(arrayBuffer)
  if (!signatureMime || !ALLOWED_MIME_SET.has(signatureMime)) {
    throw new UserFacingError("Il contenuto del file non corrisponde a un formato ammesso.")
  }

  const buffer = Buffer.from(arrayBuffer)

  const { error: uploadError } = await supabase.storage
    .from(MEDICAL_CERT_BUCKET)
    .upload(filePath, buffer, {
      contentType: file.type,
      upsert: false,
    })
  if (uploadError) {
    throw new Error(`Upload fallito: ${uploadError.message}`)
  }

  return { filePath }
}

// Link firmato per un file già caricato (path noto da DB), generato al
// momento in cui serve: vive SIGNED_URL_TTL_SECONDS e non si salva.
export async function getMedicalCertSignedUrl(
  filePath: string,
): Promise<string | null> {
  if (!filePath) return null
  const supabase = createAdminClient()
  const { data, error } = await supabase.storage
    .from(MEDICAL_CERT_BUCKET)
    .createSignedUrl(filePath, SIGNED_URL_TTL_SECONDS)
  if (error || !data?.signedUrl) {
    console.warn("[storage-medical-cert] signed url failed", {
      filePath,
      error: error?.message,
    })
    return null
  }
  return data.signedUrl
}

export async function deleteMedicalCertFile(
  filePath: string,
): Promise<StorageRemoval> {
  return removeStorageFiles(MEDICAL_CERT_BUCKET, [filePath])
}

// Hard-delete cleanup: rimuove tutti i file presenti nella cartella
// {athleteId}/ del bucket. Usato durante hard delete dell'allieva per
// non lasciare file orfani. Errori loggati ma non fatali (file orfani
// recuperabili manualmente da Supabase Dashboard).
export async function deleteAllMedicalCertFilesForAthlete(
  athleteId: string,
): Promise<StorageRemoval> {
  if (!athleteId) return { removed: 0, error: null }
  const supabase = createAdminClient()

  const { data: items, error: listError } = await supabase.storage
    .from(MEDICAL_CERT_BUCKET)
    .list(athleteId, { limit: 1000 })

  if (listError) {
    console.warn("[storage-medical-cert] list failed", {
      athleteId,
      error: listError.message,
    })
    return { removed: 0, error: listError.message }
  }

  if (!items || items.length === 0) {
    return { removed: 0, error: null }
  }

  const paths = items.map((it) => `${athleteId}/${it.name}`)
  return removeStorageFiles(MEDICAL_CERT_BUCKET, paths)
}
