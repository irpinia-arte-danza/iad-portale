"use client"

import type { PaymentMethod } from "@prisma/client"
import { RadioGroup } from "radix-ui"

import { PAYMENT_METHOD_LABELS } from "@/lib/schemas/payment"

const METHOD_ORDER = ["CASH", "TRANSFER", "POS", "SUMUP_LINK", "OTHER"] as const

// Il metodo decide la dicitura di detraibilità sulla ricevuta: si sceglie
// sempre, quello dell'ultima volta è solo un promemoria.
export function MethodPicker({
  value,
  onChange,
  lastMethod,
  disabled,
}: {
  value: PaymentMethod | undefined
  onChange: (method: PaymentMethod) => void
  lastMethod: PaymentMethod | null
  disabled: boolean
}) {
  return (
    <div className="space-y-2">
      <p id="collection-method" className="text-sm font-medium">
        Metodo di pagamento
      </p>
      <RadioGroup.Root
        aria-labelledby="collection-method"
        value={value ?? ""}
        onValueChange={(next) => onChange(next as PaymentMethod)}
        disabled={disabled}
        className="grid grid-cols-3 gap-2 sm:grid-cols-5"
      >
        {METHOD_ORDER.map((method) => (
          <RadioGroup.Item
            key={method}
            value={method}
            className="min-h-11 rounded-md border border-input px-2 text-sm outline-none transition-colors hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
          >
            {PAYMENT_METHOD_LABELS[method]}
          </RadioGroup.Item>
        ))}
      </RadioGroup.Root>
      {lastMethod ? (
        <p className="text-xs text-muted-foreground">
          L&apos;ultima volta: {PAYMENT_METHOD_LABELS[lastMethod]}
        </p>
      ) : null}
    </div>
  )
}
