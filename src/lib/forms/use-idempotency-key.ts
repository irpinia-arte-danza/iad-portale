"use client"

import { useCallback, useState } from "react"

// ─────────────────────────────────────────────────────────────────────────
// La chiave di un modulo che registra denaro (§17.58).
//
// Nasce con il modulo e resta la stessa a ogni nuovo tentativo, anche se nel
// frattempo si cambia un campo: è così che il server riconosce che il primo
// era già arrivato. Si rinnova solo dopo un salvataggio riuscito.
// ─────────────────────────────────────────────────────────────────────────
export function useIdempotencyKey(): [string, () => void] {
  const [key, setKey] = useState(() => crypto.randomUUID())
  const renew = useCallback(() => setKey(crypto.randomUUID()), [])
  return [key, renew]
}
