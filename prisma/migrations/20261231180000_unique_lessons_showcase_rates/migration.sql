-- Vincoli contro i doppioni (audit M39 e B22, §17.72).
-- Se in tabella ci sono già dei doppioni la migration si ferma senza cambiare
-- niente: prima vanno controllati con le query di sola lettura della PR.

-- Una lezione sola per orario e data: due insegnanti che aprono insieme
-- «Segna le presenze» lavorano sulla stessa riga.
-- CreateIndex
CREATE UNIQUE INDEX "lessons_schedule_id_date_key" ON "lessons"("schedule_id", "date");

-- Una sola rata attiva per partecipazione al saggio e tipo (caparra, saldo).
-- Indice PARZIALE: Prisma non lo sa descrivere, vive solo qui. Una rata
-- annullata (deleted_at) non impedisce di crearne una nuova.
CREATE UNIQUE INDEX "payment_schedules_active_showcase_rate_key"
  ON "payment_schedules"("showcase_participation_id", "fee_type")
  WHERE "deleted_at" IS NULL AND "showcase_participation_id" IS NOT NULL;

-- Valori predefiniti rimasti dalla creazione delle tabelle: updated_at lo
-- scrive Prisma (@updatedAt), lo schema non li prevede.
-- AlterTable
ALTER TABLE "costume_assignments" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "costumes" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "showcase_participations" ALTER COLUMN "updated_at" DROP DEFAULT;
