import { paymentsRegistered } from "@/lib/events/event-texts"

// Dentro il riquadro che cancella uno stage o un saggio
export function PaidEventWarning({ count }: { count: number }) {
  if (count === 0) return null
  return (
    <p className="rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
      <strong>{paymentsRegistered(count)}.</strong> {count === 1 ? "Resta" : "Restano"} in
      contabilità, ricevute comprese: cancellando non si storna e non si rimborsa niente.
    </p>
  )
}
