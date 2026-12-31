import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

import { LogoSlotUpload } from "./logo-slot-upload"

interface BrandTabProps {
  initialLogos: {
    logoUrl: string | null
    logoDarkUrl: string | null
    faviconUrl: string | null
  }
}

export function BrandTab({ initialLogos }: BrandTabProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Loghi</CardTitle>
        <CardDescription>
          Carica i loghi dell&apos;ASD. Compaiono nel portale, nelle email e nelle ricevute.
          Dimensione massima 2 MB per file.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2">
        <LogoSlotUpload
          slot="logo-light"
          title="Logo principale (tema chiaro)"
          description="In alto nel portale e nelle ricevute"
          hint="PNG o JPEG · Sfondo chiaro consigliato"
          printed
          initialUrl={initialLogos.logoUrl}
        />
        <LogoSlotUpload
          slot="logo-dark"
          title="Logo alternativo (tema scuro)"
          description="Si vede quando il tema è scuro"
          hint="PNG o JPEG · Ottimizzato per sfondi scuri"
          initialUrl={initialLogos.logoDarkUrl}
        />
        <LogoSlotUpload
          slot="favicon"
          title="Icona del sito"
          description="La piccola icona nella scheda del browser"
          hint="PNG o ICO · 32×32 o 64×64"
          initialUrl={initialLogos.faviconUrl}
          previewClassName="h-24"
        />
      </CardContent>
    </Card>
  )
}
