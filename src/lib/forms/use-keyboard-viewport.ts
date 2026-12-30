"use client"

import { useSyncExternalStore } from "react"

// Lo spazio che resta sopra la tastiera a schermo, null se è chiusa.
//
// Su iPad la tastiera non rimpicciolisce la pagina: copre la parte bassa, e
// un dialog centrato ci finisce sotto. Lo dice solo `visualViewport`. Lo zoom
// con due dita la rimpicciolisce allo stesso modo, per questo si conta la
// scala.
const MIN_KEYBOARD_HEIGHT = 120

function snapshot(): string {
  const viewport = window.visualViewport
  if (!viewport || viewport.scale > 1.05) return ""
  const covered = document.documentElement.clientHeight - viewport.height
  if (covered < MIN_KEYBOARD_HEIGHT) return ""
  return `${Math.round(viewport.offsetTop)} ${Math.round(viewport.height)}`
}

function subscribe(onChange: () => void): () => void {
  const viewport = window.visualViewport
  viewport?.addEventListener("resize", onChange)
  viewport?.addEventListener("scroll", onChange)
  return () => {
    viewport?.removeEventListener("resize", onChange)
    viewport?.removeEventListener("scroll", onChange)
  }
}

export function useKeyboardViewport(): { top: number; height: number } | null {
  const value = useSyncExternalStore(subscribe, snapshot, () => "")
  if (!value) return null
  const [top, height] = value.split(" ").map(Number)
  return { top, height }
}
