"use client"

import { useRouter } from "next/navigation"
import { Loader2, Trash2 } from "lucide-react"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PaidEventWarning } from "@/components/paid-event-warning"

import { softDeleteShowcase } from "../../actions"
import { ShowcaseForm } from "../../_components/showcase-form"
import type { ShowcaseWithDetails } from "../../queries"

import { formatEuro } from "@/lib/utils/format"
import { callAction } from "@/lib/actions/call-action"
import { useActionPending } from "@/lib/actions/use-action-pending"
type Props = {
  showcase: ShowcaseWithDetails
  // Pagamenti già registrati: caparre, saldi e costumi
  paidCount: number
}


const DATE_IT = new Intl.DateTimeFormat("it-IT", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
})

export function ShowcaseInfoTab({ showcase, paidCount }: Props) {
  const router = useRouter()
  const [pendingDelete, startDeleteTransition] = useActionPending()

  function onDelete() {
    startDeleteTransition(async () => {
      const res = await callAction(() => softDeleteShowcase(showcase.id, paidCount))
      if (!res.ok) {
        toast.error(res.error)
        router.refresh()
      } else {
        toast.success("Saggio spostato nel Cestino")
        router.push("/admin/showcase")
        return "leaving"
      }
    })
  }

  const totalCents =
    showcase.firstInstallmentCents + showcase.secondInstallmentCents

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>Dettagli saggio</CardTitle>
        </CardHeader>
        <CardContent>
          <ShowcaseForm
            mode="edit"
            showcaseId={showcase.id}
            defaultValues={{
              title: showcase.title,
              description: showcase.description ?? "",
              date: showcase.date,
              location: showcase.location ?? "",
              rehearsalDate: showcase.rehearsalDate,
              firstInstallmentEur: showcase.firstInstallmentCents / 100,
              secondInstallmentEur: showcase.secondInstallmentCents / 100,
              firstDeadline: showcase.firstDeadline,
              secondDeadline: showcase.secondDeadline,
            }}
          />
        </CardContent>
      </Card>

      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Riepilogo</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Totale contributo</span>
              <span className="font-mono font-medium">
                {formatEuro(totalCents)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Caparra</span>
              <span className="font-mono">
                {formatEuro(showcase.firstInstallmentCents)}
              </span>
            </div>
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>entro</span>
              <span>{DATE_IT.format(showcase.firstDeadline)}</span>
            </div>
            <div className="flex justify-between pt-2">
              <span className="text-muted-foreground">Saldo</span>
              <span className="font-mono">
                {formatEuro(showcase.secondInstallmentCents)}
              </span>
            </div>
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>entro</span>
              <span>{DATE_IT.format(showcase.secondDeadline)}</span>
            </div>
            {showcase.rehearsalDate ? (
              <div className="flex justify-between border-t pt-2">
                <span className="text-muted-foreground">Prove generali</span>
                <span>{DATE_IT.format(showcase.rehearsalDate)}</span>
              </div>
            ) : null}
          </CardContent>
        </Card>

        {showcase.deletedAt === null && (
          <Card className="border-destructive/40">
            <CardHeader>
              <CardTitle className="text-base text-destructive">
                Zona pericolosa
              </CardTitle>
            </CardHeader>
            <CardContent>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    variant="destructive"
                    className="w-full"
                    disabled={pendingDelete}
                  >
                    {pendingDelete ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Cancellazione…
                      </>
                    ) : (
                      <>
                        <Trash2 className="h-4 w-4" />
                        Cancella saggio
                      </>
                    )}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>
                      Cancellare il saggio?
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      Il saggio va nel Cestino, da dove si può ripristinare con partecipanti e costumi. Finché è lì, le famiglie non vedono le rate da pagare.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <PaidEventWarning count={paidCount} />
                  <AlertDialogFooter>
                    <AlertDialogCancel>Annulla</AlertDialogCancel>
                    <AlertDialogAction onClick={onDelete}>
                      {paidCount > 0 ? "Cancella lo stesso" : "Cancella"}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}
