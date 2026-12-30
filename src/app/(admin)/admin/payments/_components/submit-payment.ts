import { toast } from "sonner"

import { callAction, isConnectionFailure } from "@/lib/actions/call-action"
import type { PaymentCreateValues } from "@/lib/schemas/payment"

import type { SaveFailure } from "../../_components/save-failure-notice"
import { registerPayment } from "../actions"

// Un tentativo di incasso. Un tentativo ripetuto con la stessa chiave torna
// con il pagamento già salvato e passa dalla stessa strada del primo: chiave
// nuova e avanti verso la ricevuta.
export async function submitPayment(
  payload: PaymentCreateValues,
  on: {
    saved: (paymentId: string) => void
    failed: (failure: SaveFailure) => void
  },
): Promise<void> {
  const result = await callAction(() => registerPayment(payload))

  if (result.ok) {
    toast.success("Pagamento registrato")
    for (const warning of result.data.warnings) toast.warning(warning)
    on.saved(result.data.id)
    return
  }

  if (isConnectionFailure(result)) {
    on.failed({
      message:
        "Connessione assente o lenta: il pagamento potrebbe essere già registrato. Puoi riprovare da qui senza cambiare niente: non viene registrato due volte.",
      link: { href: "/admin/payments", label: "Apri Pagamenti" },
    })
    return
  }

  const existingId = "existingId" in result ? result.existingId : undefined
  on.failed({
    message: result.error,
    link: existingId
      ? {
          href: `/admin/payments?pagamento=${existingId}`,
          label: "Apri il pagamento registrato",
        }
      : undefined,
  })
}
