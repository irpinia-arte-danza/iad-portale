import { ReceiptIssueProvider } from "./_components/receipt-issue-provider"

// La finestra della ricevuta sta qui, sopra la pagina: resta aperta anche se
// l'elenco si aggiorna, si svuota o cambia pagina
export default function PaymentsLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <ReceiptIssueProvider>{children}</ReceiptIssueProvider>
}
