"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { Textarea } from "@/components/ui/textarea"
import {
  paymentReverseSchema,
  type PaymentReverseValues,
} from "@/lib/schemas/payment"
import { callAction } from "@/lib/actions/call-action"
import { useActionPending } from "@/lib/actions/use-action-pending"
import { useResetOnOpen } from "@/lib/forms/use-reset-on-open"

import { reversePayment } from "../actions"

interface PaymentReverseDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  payment: {
    id: string
    athleteName: string
    // Numero della ricevuta valida che lo storno annullerà (se emessa)
    validReceiptNumber?: string | null
    // Scadenze chiuse dal pagamento, che lo storno riapre tutte
    reopenSchedules?: string[]
  }
  onSuccess?: () => void
}

export function PaymentReverseDialog({
  open,
  onOpenChange,
  payment,
  onSuccess,
}: PaymentReverseDialogProps) {
  const [isPending, startTransition] = useActionPending()

  const defaultValues: PaymentReverseValues = { reversalReason: "" }
  const form = useForm<PaymentReverseValues>({
    resolver: zodResolver(paymentReverseSchema),
    defaultValues,
  })
  useResetOnOpen(form.reset, open, defaultValues)

  function onSubmit(values: PaymentReverseValues) {
    startTransition(async () => {
      const result = await callAction(() => reversePayment(payment.id, values))
      if (result.ok) {
        const cancelled = result.data?.cancelledReceiptNumber
        toast.success(
          cancelled
            ? `Pagamento stornato · ricevuta n. ${cancelled} annullata`
            : "Pagamento stornato",
        )
        onOpenChange(false)
        form.reset()
        onSuccess?.()
      } else {
        toast.error(result.error)
      }
    })
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Stornare questo pagamento?</AlertDialogTitle>
          <AlertDialogDescription>
            Il pagamento di {payment.athleteName} resta nell&apos;elenco, segnato come{" "}
            <strong>Stornato</strong>. Non si può tornare indietro: per
            correggerlo si registra un incasso nuovo.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {payment.validReceiptNumber ? (
          <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200">
            La ricevuta <strong className="font-mono">n. {payment.validReceiptNumber}</strong>{" "}
            verrà <strong>annullata</strong>: mantiene il suo numero, resta
            nell&apos;elenco ricevute e il PDF riporterà la dicitura ANNULLATA.
          </p>
        ) : null}
        {payment.reopenSchedules && payment.reopenSchedules.length > 0 ? (
          <div className="rounded-md border p-3 text-sm">
            <p className="font-medium">
              {payment.reopenSchedules.length === 1
                ? "Tornerà da pagare questa scadenza:"
                : `Torneranno da pagare queste ${payment.reopenSchedules.length} scadenze:`}
            </p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted-foreground">
              {payment.reopenSchedules.map((description, index) => (
                <li key={`${index}-${description}`}>{description}</li>
              ))}
            </ul>
          </div>
        ) : null}
        <Form {...form}>
          <form
            id="payment-reverse-form"
            onSubmit={form.handleSubmit(onSubmit)}
            className="space-y-4"
          >
            <FormField
              control={form.control}
              name="reversalReason"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Motivo dello storno</FormLabel>
                  <FormControl>
                    <Textarea
                      rows={3}
                      placeholder="Es. Importo errato, duplicato, rimborso…"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </form>
        </Form>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>Annulla</AlertDialogCancel>
          <Button
            type="submit"
            form="payment-reverse-form"
            disabled={isPending}
            variant="destructive"
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Storno…
              </>
            ) : (
              "Storna pagamento"
            )}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
