import { toast } from "sonner"

import { callAction, isConnectionFailure } from "@/lib/actions/call-action"
import type { ExpenseCreateValues } from "@/lib/schemas/expense"

import type { SaveFailure } from "../../_components/save-failure-notice"
import { registerExpense } from "../actions"

// Come submitPayment, per le spese
export async function submitExpense(
  payload: ExpenseCreateValues,
  on: { saved: () => void; failed: (failure: SaveFailure) => void },
): Promise<void> {
  const result = await callAction(() => registerExpense(payload))

  if (result.ok) {
    toast.success("Spesa registrata")
    on.saved()
    return
  }

  if (isConnectionFailure(result)) {
    on.failed({
      message:
        "Connessione assente o lenta: la spesa potrebbe essere già registrata. Puoi riprovare da qui senza cambiare niente: non viene registrata due volte.",
      link: { href: "/admin/expenses", label: "Apri Spese" },
    })
    return
  }

  const existingId = "existingId" in result ? result.existingId : undefined
  on.failed({
    message: result.error,
    link: existingId
      ? {
          href: `/admin/expenses?spesa=${existingId}`,
          label: "Apri la spesa registrata",
        }
      : undefined,
  })
}
