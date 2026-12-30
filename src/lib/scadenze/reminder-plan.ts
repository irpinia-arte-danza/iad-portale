import type { ScheduleStatus } from "@prisma/client"

import {
  resolveCommunicationRecipient,
  type CommunicationRecipient,
  type RecipientAthlete,
} from "@/lib/communications/recipient"

import { reminderBlock, reminderBlocker, type ReminderBlock } from "./still-due"

// ─────────────────────────────────────────────────────────────────────────
// Chi riceve il sollecito, e chi resta fuori.
//
// La stessa funzione decide prima (il numero sul tasto, l'elenco di chi resta
// fuori) e durante l'invio: il tasto diceva «Invia 11 email» anche quando tre
// famiglie non potevano riceverla, e dopo usciva «4 saltate» senza nomi.
// ─────────────────────────────────────────────────────────────────────────

export type LeftOutReason =
  | ReminderBlock
  | "NO_EMAIL"
  | "NO_EMAIL_NO_PHONE"
  | "NO_PARENT"

type ReminderAthlete = Omit<RecipientAthlete, "parentRelations"> & {
  phone: string | null
  parentRelations: (RecipientAthlete["parentRelations"][number] & {
    parent: { phone: string | null }
  })[]
}

export type ReminderTarget =
  | { ok: true; recipient: CommunicationRecipient }
  | { ok: false; reason: LeftOutReason; message: string }

export function resolveReminderTarget(
  schedule: { status: ScheduleStatus; dueDate: Date },
  athlete: ReminderAthlete,
  at: Date = new Date(),
): ReminderTarget {
  const block = reminderBlock(schedule, at)
  if (block) {
    return {
      ok: false,
      reason: block,
      message: reminderBlocker(schedule, at) ?? "",
    }
  }

  // Il genitore collegato, oppure l'allieva stessa se non ne ha. I solleciti
  // di pagamento non guardano l'interruttore delle comunicazioni.
  const resolved = resolveCommunicationRecipient(athlete, { at })
  if (resolved.ok) return resolved
  if (resolved.reason === "MINOR_NO_PARENT") {
    return { ok: false, reason: "NO_PARENT", message: resolved.message }
  }
  const parent = athlete.parentRelations[0]?.parent
  const phone = (parent ? parent.phone : athlete.phone)?.trim()
  return {
    ok: false,
    reason: phone ? "NO_EMAIL" : "NO_EMAIL_NO_PHONE",
    message: resolved.message,
  }
}

const LEFT_OUT_TEXT: Record<LeftOutReason, (names: string) => string> = {
  NO_EMAIL: (names) => `${names} senza email: usa WhatsApp`,
  NO_EMAIL_NO_PHONE: (names) => `${names} senza email né telefono`,
  NO_PARENT: (names) => `${names} senza genitore`,
  PAID: (names) => `${names}: rata già incassata`,
  WAIVED: (names) => `${names}: rata non dovuta`,
  NOT_OVERDUE: (names) => `${names}: rata non ancora scaduta`,
}

const REASON_ORDER = Object.keys(LEFT_OUT_TEXT) as LeftOutReason[]

export type PlanPerson = { id: string; firstName: string; lastName: string }

// "ottobre e novembre" · "ottobre, novembre e dicembre"
export function formatList(values: string[]): string {
  if (values.length <= 1) return values[0] ?? ""
  return `${values.slice(0, -1).join(", ")} e ${values[values.length - 1]}`
}

/**
 * "Gambale e Zoina senza email: usa WhatsApp · Lepore senza genitore".
 *
 * Basta il cognome, tranne quando nella selezione ce l'hanno in due: allora
 * «Cognome Nome». null se non resta fuori nessuno.
 */
export function leftOutLabel(
  leftOut: { athlete: PlanPerson; reason: LeftOutReason }[],
  everyone: PlanPerson[],
): string | null {
  const nameOf = (person: PlanPerson) =>
    everyone.some((p) => p.id !== person.id && p.lastName === person.lastName)
      ? `${person.lastName} ${person.firstName}`
      : person.lastName

  const parts = REASON_ORDER.flatMap((reason) => {
    const names = [
      ...new Map(
        leftOut
          .filter((entry) => entry.reason === reason)
          .map((entry) => [entry.athlete.id, nameOf(entry.athlete)]),
      ).values(),
    ].sort((a, b) => a.localeCompare(b, "it"))
    return names.length > 0 ? [LEFT_OUT_TEXT[reason](formatList(names))] : []
  })
  return parts.length > 0 ? parts.join(" · ") : null
}
