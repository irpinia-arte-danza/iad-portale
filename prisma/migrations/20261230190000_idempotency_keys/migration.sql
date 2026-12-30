-- Chiave di idempotenza su pagamenti e spese: lo stesso modulo inviato due
-- volte salva una riga sola (§17.58).
-- Additiva: colonne facoltative, le righe esistenti restano vuote. Più righe
-- vuote non violano l'indice unico.

-- AlterTable
ALTER TABLE "payments" ADD COLUMN "idempotency_key" UUID;

-- AlterTable
ALTER TABLE "expenses" ADD COLUMN "idempotency_key" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "payments_idempotency_key_key" ON "payments"("idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "expenses_idempotency_key_key" ON "expenses"("idempotency_key");
