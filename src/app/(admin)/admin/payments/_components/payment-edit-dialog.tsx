"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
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
  paymentUpdateSchema,
  type PaymentUpdateValues,
} from "@/lib/schemas/payment"
import { callAction } from "@/lib/actions/call-action"
import { useActionPending } from "@/lib/actions/use-action-pending"
import { useResetOnOpen } from "@/lib/forms/use-reset-on-open"

import { updatePayment } from "../actions"

interface PaymentEditDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  payment: {
    id: string
    notes: string | null
    // La descrizione di un pagamento libero, stampata sulla ricevuta
    notesPrinted: boolean
    // Causale Altro: la descrizione non si può svuotare
    notesRequired: boolean
    hasReceipt: boolean
    athleteName: string
  }
  onSuccess?: () => void
}

export function PaymentEditDialog({
  open,
  onOpenChange,
  payment,
  onSuccess,
}: PaymentEditDialogProps) {
  const [isPending, startTransition] = useActionPending()
  const { notesPrinted } = payment

  const defaultValues: PaymentUpdateValues = { notes: payment.notes ?? "" }
  const form = useForm<PaymentUpdateValues>({
    resolver: zodResolver(paymentUpdateSchema(payment.notesRequired)),
    defaultValues,
  })
  useResetOnOpen(form.reset, open, defaultValues)

  function onSubmit(values: PaymentUpdateValues) {
    startTransition(async () => {
      const result = await callAction(() => updatePayment(payment.id, values))
      if (result.ok) {
        toast.success(
          notesPrinted ? "Descrizione aggiornata" : "Note aggiornate",
        )
        onOpenChange(false)
        onSuccess?.()
      } else {
        toast.error(result.error)
      }
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {notesPrinted ? "Modifica descrizione" : "Modifica note interne"}
          </DialogTitle>
          <DialogDescription>
            Pagamento di {payment.athleteName}.{" "}
            {!notesPrinted
              ? "Le note interne non compaiono sulla ricevuta. "
              : payment.hasReceipt
                ? "La ricevuta già emessa non cambia. "
                : ""}
            Per correggere altri dati, storna il pagamento e registra quello
            corretto.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form
            id="payment-edit-form"
            onSubmit={form.handleSubmit(onSubmit)}
            className="space-y-4"
          >
            <FormField
              control={form.control}
              name="notes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    {notesPrinted
                      ? "Descrizione (stampata sulla ricevuta)"
                      : "Note interne"}
                  </FormLabel>
                  <FormControl>
                    <Textarea
                      rows={4}
                      placeholder={notesPrinted ? "Es. noleggio body" : undefined}
                      {...field}
                      value={field.value ?? ""}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </form>
        </Form>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isPending}
          >
            Annulla
          </Button>
          <Button
            type="submit"
            form="payment-edit-form"
            disabled={isPending}
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Salvataggio…
              </>
            ) : (
              "Salva"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
