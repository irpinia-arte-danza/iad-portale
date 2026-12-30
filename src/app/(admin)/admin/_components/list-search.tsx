"use client"

import { useEffect, useState, useTransition } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { Search, X } from "lucide-react"

import { Input } from "@/components/ui/input"

// Il campo di ricerca degli elenchi: scrive `?search=` con un attimo di
// ritardo. Era copiato in sette file.
//
// L'indirizzo può cambiare anche da fuori: «Cancella ricerca» sotto l'elenco
// vuoto, il tasto Indietro. In quel caso il campo lo segue; prima il testo
// vecchio restava e tornava nell'indirizzo da solo.
export function ListSearch({ placeholder }: { placeholder: string }) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [, startTransition] = useTransition()

  const current = searchParams.get("search") ?? ""
  const [value, setValue] = useState(current)
  const [seen, setSeen] = useState(current)
  // Ricerche partite da qui e non ancora arrivate nell'indirizzo: quando
  // arrivano non devono toccare quello che nel frattempo si è scritto
  const [sent, setSent] = useState<string[]>([])

  if (current !== seen) {
    setSeen(current)
    const index = sent.indexOf(current)
    setSent(sent.slice(index + 1))
    if (index === -1) {
      setSent([])
      setValue(current)
    }
  }

  useEffect(() => {
    const trimmed = value.trim()
    if (trimmed === current) return
    const timer = setTimeout(() => {
      const params = new URLSearchParams(searchParams.toString())
      if (trimmed) params.set("search", trimmed)
      else params.delete("search")
      // Nuova ricerca: si riparte dalla prima pagina
      params.delete("page")
      const query = params.toString()
      setSent((prev) => [...prev, trimmed])
      startTransition(() => {
        router.push(query ? `${pathname}?${query}` : pathname)
      })
    }, 300)
    return () => clearTimeout(timer)
  }, [value, current, pathname, router, searchParams])

  return (
    <div className="relative w-full sm:max-w-sm">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        type="search"
        placeholder={placeholder}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="pl-9 pr-9"
      />
      {value && (
        <button
          type="button"
          aria-label="Cancella ricerca"
          onClick={() => setValue("")}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:bg-muted"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
}
