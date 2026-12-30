import type { Prisma } from "@prisma/client"

/**
 * Tiene ferma la riga del pagamento fino alla fine della transazione.
 *
 * Emissione della ricevuta, storno ed eliminazione la chiamano come PRIMA
 * cosa e solo dopo rileggono lo stato: chi arriva secondo aspetta il primo e
 * vede quello che ha fatto. Senza, uno storno e un'emissione insieme
 * lasciavano una ricevuta valida su un pagamento stornato.
 */
export async function lockPayment(
  tx: Prisma.TransactionClient,
  paymentId: string,
): Promise<void> {
  await tx.$queryRaw`SELECT id FROM payments WHERE id = ${paymentId}::uuid FOR UPDATE`
}
