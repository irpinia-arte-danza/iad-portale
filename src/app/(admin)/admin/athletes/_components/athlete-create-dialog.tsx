"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"
import { Plus } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"

import { AthleteForm, type AthleteFormProps } from "./athlete-form"

// «Aggiungi allieva» dall'elenco e, con un genitore, «Aggiungi figlia» dalla
// sua scheda: stesso modulo, con i dati della famiglia già scritti
export function AthleteCreateDialog({
  guardian,
  defaultValues,
}: Pick<AthleteFormProps, "guardian" | "defaultValues">) {
  const router = useRouter()
  const [open, setOpen] = useState(false)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant={guardian ? "outline" : "default"}
          className={guardian ? "min-h-11" : undefined}
        >
          <Plus className="h-4 w-4" />
          {guardian ? "Aggiungi figlia" : "Aggiungi allieva"}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {guardian ? "Aggiungi figlia" : "Aggiungi allieva"}
          </DialogTitle>
          <DialogDescription>
            {guardian
              ? `Sarà già collegata a ${guardian.name}. Cognome e residenza sono quelli della famiglia: controllali.`
              : "Inserisci i dati anagrafici base. Appena salvi si apre la sua scheda, con l'elenco di quello che resta da completare: genitore, corso, certificato e tessera."}
          </DialogDescription>
        </DialogHeader>
        <AthleteForm
          mode="create"
          guardian={guardian}
          linkedParents={guardian ? 1 : 0}
          defaultValues={defaultValues}
          anagraficaOpen={guardian !== undefined}
          onSuccess={(athleteId) => {
            setOpen(false)
            // Dalla lista alla scheda appena creata: è lì che si completa
            if (athleteId) router.push(`/admin/athletes/${athleteId}`)
          }}
        />
      </DialogContent>
    </Dialog>
  )
}
