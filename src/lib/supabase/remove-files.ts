import "server-only"

import { createAdminClient } from "./admin-client"

export type StorageRemoval = {
  // Quanti file lo Storage dice di aver tolto. Un file che non c'era più non
  // conta e non è un errore: lo Storage risponde ok con un elenco più corto.
  removed: number
  error: string | null
}

// Un solo modo di togliere file dai bucket, che dice com'è andata: chi
// chiama scrive nell'audit questo esito, non quello che sperava. Non lancia.
export async function removeStorageFiles(
  bucket: string,
  paths: string[],
): Promise<StorageRemoval> {
  if (paths.length === 0) return { removed: 0, error: null }
  try {
    const { data, error } = await createAdminClient()
      .storage.from(bucket)
      .remove(paths)
    if (!error) return { removed: data?.length ?? 0, error: null }
    console.warn("[storage] delete failed", {
      bucket,
      count: paths.length,
      error: error.message,
    })
    return { removed: 0, error: error.message }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.warn("[storage] delete failed", { bucket, count: paths.length, error: message })
    return { removed: 0, error: message }
  }
}

// Un file appena caricato il cui salvataggio in DB è fallito. Prima di
// toglierlo si chiede al DB se una riga lo punta: una connessione caduta sul
// commit dà errore anche quando il salvataggio è riuscito, e un modulo
// firmato o un certificato in più nel bucket si sistema, uno perso no.
export async function discardUnsavedFile(
  bucket: string,
  path: string,
  countReferences: () => Promise<number>,
): Promise<void> {
  try {
    if ((await countReferences()) > 0) return
  } catch {
    console.warn("[storage] uploaded file kept: database not reachable", { bucket })
    return
  }
  await removeStorageFiles(bucket, [path])
}
