"use client"

import { useEffect, useRef } from "react"

// La destinazione di un link con l'ancora (…?tab=documenti#tessera) dentro un
// blocco che compare solo con quella scheda. Il router cerca l'ancora prima
// che il blocco sia nella pagina e resta dov'è: qui si scende quando c'è.
export function ScrollTarget({
  id,
  children,
}: {
  id: string
  children: React.ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (window.location.hash === `#${id}`) ref.current?.scrollIntoView()
  }, [id])

  return (
    <div ref={ref} id={id} className="scroll-mt-20">
      {children}
    </div>
  )
}
