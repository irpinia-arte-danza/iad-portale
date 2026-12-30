"use client"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  children: React.ReactNode
}

// Riquadro al centro da 1024 in su, pannello dal basso sotto. È un solo
// riquadro che cambia aspetto con il CSS: con due componenti diversi, girare
// l'iPad smontava il modulo a metà.
export function FormPanel({
  open,
  onOpenChange,
  title,
  description,
  children,
}: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-none sm:max-w-none lg:max-w-sm max-lg:inset-x-0 max-lg:top-auto max-lg:bottom-0 max-lg:max-h-[92dvh] max-lg:translate-x-0 max-lg:translate-y-0 max-lg:rounded-b-none">
        <DialogHeader className="max-lg:pr-12">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  )
}
