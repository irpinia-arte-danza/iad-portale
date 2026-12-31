"use server"

import { revalidatePath } from "next/cache"

import { AuditAction, Prisma, UserRole } from "@prisma/client"

import { prisma } from "@/lib/prisma"
import { requireAdmin } from "@/lib/auth/require-admin"
import { unreferencedConsentFiles } from "@/lib/consents/shared-file"
import type { ActionResult } from "@/lib/schemas/common"
import { uuidSchema } from "@/lib/schemas/common"
import {
  deleteAffiliationCardFile,
  deleteAllAffiliationCardFilesForAthlete,
} from "@/lib/supabase/storage-affiliation-card"
import type { StorageRemoval } from "@/lib/supabase/remove-files"
import { deleteConsentFiles } from "@/lib/supabase/storage-consent"
import {
  deleteAllMedicalCertFilesForAthlete,
  deleteMedicalCertFile,
} from "@/lib/supabase/storage-medical-cert"
import { overbookedStagesOf } from "@/lib/stages/full-stages"
import { logError } from "@/lib/logging/log-error"
import { GENERIC_ERROR_MESSAGE } from "@/lib/errors"

const CESTINO_PATH = "/admin/cestino"

function normalizeName(s: string): string {
  return s.trim().replace(/\s+/g, " ").toLowerCase()
}

function mapPrismaError(error: unknown): string {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2025") return "Elemento non trovato"
    // Capita ripristinando una tessera il cui anno, nel frattempo, è stato
    // preso da un'altra: l'indice unico parziale la rifiuta, ed è giusto così
    if (error.code === "P2002") {
      return "Impossibile ripristinare: esiste già un elemento che occupa quel posto"
    }
  }
  logError("[cestino action] error", error)
  return GENERIC_ERROR_MESSAGE
}

type EntityKind =
  | "athlete"
  | "parent"
  | "teacher"
  | "course"
  | "expense"
  | "cert"
  | "card"
  | "enrollment"
  | "stage"
  | "showcase"
  | "costume"

const REVALIDATE_PATHS: Record<EntityKind, string[]> = {
  athlete: ["/admin/athletes", "/admin/stages", "/admin/showcase"],
  parent: ["/admin/parents"],
  teacher: ["/admin/teachers"],
  course: ["/admin/courses"],
  expense: ["/admin/expenses"],
  cert: [],
  card: ["/admin/tessere"],
  enrollment: ["/admin/scadenze"],
  stage: ["/admin/stages", "/admin/scadenze"],
  showcase: ["/admin/showcase"],
  costume: ["/admin/showcase"],
}

const AUDIT_ACTIONS: Record<
  EntityKind,
  | "RESTORE_ATHLETE"
  | "RESTORE_PARENT"
  | "RESTORE_TEACHER"
  | "RESTORE_COURSE"
  | "RESTORE_EXPENSE"
  | "RESTORE_CERT"
  | "RESTORE_CARD"
  | "RESTORE_ENROLLMENT"
  | "RESTORE"
  | "RESTORE_SHOWCASE"
  | "RESTORE_COSTUME"
> = {
  athlete: "RESTORE_ATHLETE",
  parent: "RESTORE_PARENT",
  teacher: "RESTORE_TEACHER",
  course: "RESTORE_COURSE",
  expense: "RESTORE_EXPENSE",
  cert: "RESTORE_CERT",
  card: "RESTORE_CARD",
  enrollment: "RESTORE_ENROLLMENT",
  // Senza un valore suo: aggiungerlo all'enum vorrebbe una migration, e
  // entityType dice già che è uno stage
  stage: "RESTORE",
  showcase: "RESTORE_SHOWCASE",
  costume: "RESTORE_COSTUME",
}

const ENTITY_TYPE: Record<EntityKind, string> = {
  athlete: "Athlete",
  parent: "Parent",
  teacher: "Teacher",
  course: "Course",
  expense: "Expense",
  cert: "MedicalCertificate",
  card: "Affiliation",
  enrollment: "CourseEnrollment",
  stage: "Stage",
  showcase: "Showcase",
  costume: "Costume",
}

// Ripristino dal cestino = accesso al portale di nuovo utilizzabile (il
// soft delete di genitore/insegnante disattiva l'utente collegato). Gli
// utenti "ritirati" (deletedAt valorizzato) restano disattivi.
async function reactivateProfileUser(userId: string, role: UserRole) {
  await prisma.user.updateMany({
    where: { id: userId, role, deletedAt: null },
    data: { isActive: true },
  })
}

// notice: qualcosa da sapere dopo il ripristino, che comunque è riuscito
type RestoreResult = ActionResult<{ notice: string | null }>

async function doRestore(
  kind: EntityKind,
  id: string,
): Promise<RestoreResult> {
  const { userId } = await requireAdmin()

  const idParsed = uuidSchema.safeParse(id)
  if (!idParsed.success) {
    return { ok: false, error: "Identificativo non valido" }
  }

  try {
    let athleteIdForRevalidate: string | null = null
    let notice: string | null = null

    switch (kind) {
      case "athlete": {
        const athlete = await prisma.athlete.update({
          where: { id: idParsed.data },
          data: { deletedAt: null },
          select: { userId: true },
        })
        // Riattiva l'accesso proprio, se ne aveva uno
        if (athlete.userId) {
          await reactivateProfileUser(athlete.userId, UserRole.ATHLETE)
        }
        notice = await overbookedStagesOf(idParsed.data)
        break
      }
      case "parent": {
        const parent = await prisma.parent.update({
          where: { id: idParsed.data },
          data: { deletedAt: null },
          select: { userId: true },
        })
        if (parent.userId) {
          await reactivateProfileUser(parent.userId, UserRole.PARENT)
        }
        break
      }
      case "teacher": {
        const teacher = await prisma.teacher.update({
          where: { id: idParsed.data },
          data: { deletedAt: null },
          select: { userId: true },
        })
        if (teacher.userId) {
          await reactivateProfileUser(teacher.userId, UserRole.TEACHER)
        }
        break
      }
      case "course":
        await prisma.course.update({
          where: { id: idParsed.data },
          data: { deletedAt: null },
        })
        break
      case "expense":
        await prisma.expense.update({
          where: { id: idParsed.data },
          data: { deletedAt: null },
        })
        break
      case "cert": {
        const cert = await prisma.medicalCertificate.update({
          where: { id: idParsed.data },
          data: { deletedAt: null },
          select: { athleteId: true },
        })
        athleteIdForRevalidate = cert.athleteId
        break
      }
      case "card": {
        // Una tessera ripristinata torna a occupare il suo anno: se nel
        // frattempo ne è stata caricata un'altra per quell'anno, l'indice
        // unico parziale rifiuta il ripristino ed è giusto così
        const card = await prisma.affiliation.update({
          where: { id: idParsed.data },
          data: { deletedAt: null },
          select: { athleteId: true },
        })
        athleteIdForRevalidate = card.athleteId
        break
      }
      case "enrollment": {
        const current = await prisma.courseEnrollment.findUnique({
          where: { id: idParsed.data },
          select: { athleteId: true, deletedAt: true },
        })
        if (!current?.deletedAt) {
          return { ok: false, error: "Iscrizione non trovata nel cestino" }
        }
        // Tornano indietro solo le rate annullate NELLO STESSO istante
        // dell'iscrizione: quelle cancellate prima da un ritiro erano già state
        // chiuse per un altro motivo e restano dove sono.
        const stamp = current.deletedAt
        await prisma.$transaction([
          prisma.courseEnrollment.update({
            where: { id: idParsed.data },
            data: { deletedAt: null },
          }),
          prisma.paymentSchedule.updateMany({
            where: { courseEnrollmentId: idParsed.data, deletedAt: stamp },
            data: { deletedAt: null },
          }),
          // Il contributo di iscrizione annuale, se era stato annullato con lei
          prisma.paymentSchedule.updateMany({
            where: {
              athleteId: current.athleteId,
              feeType: "ASSOCIATION",
              deletedAt: stamp,
            },
            data: { deletedAt: null },
          }),
        ])
        athleteIdForRevalidate = current.athleteId
        break
      }
      case "stage":
        // Iscrizioni e rate non sono mai state toccate: tornano con lui.
        // Le iscrizioni restano chiuse, come le lascia la cancellazione.
        await prisma.stage.update({
          where: { id: idParsed.data },
          data: { deletedAt: null },
        })
        notice =
          "Le iscrizioni sono chiuse: se servono ancora, riaprile dalla scheda dello stage."
        break
      case "showcase":
        await prisma.showcase.update({
          where: { id: idParsed.data },
          data: { deletedAt: null },
        })
        break
      case "costume":
        await prisma.costume.update({
          where: { id: idParsed.data },
          data: { deletedAt: null },
        })
        break
    }

    await prisma.auditLog.create({
      data: {
        userId,
        action: AUDIT_ACTIONS[kind],
        entityType: ENTITY_TYPE[kind],
        entityId: idParsed.data,
      },
    })

    revalidatePath(CESTINO_PATH)
    for (const path of REVALIDATE_PATHS[kind]) {
      revalidatePath(path)
    }
    if (athleteIdForRevalidate) {
      revalidatePath(`/admin/athletes/${athleteIdForRevalidate}`)
    }

    return { ok: true, data: { notice } }
  } catch (error) {
    return { ok: false, error: mapPrismaError(error) }
  }
}

export async function restoreAthlete(id: string): Promise<RestoreResult> {
  return doRestore("athlete", id)
}

export async function restoreParent(id: string): Promise<RestoreResult> {
  return doRestore("parent", id)
}

export async function restoreTeacher(id: string): Promise<RestoreResult> {
  return doRestore("teacher", id)
}

export async function restoreCourse(id: string): Promise<RestoreResult> {
  return doRestore("course", id)
}

export async function restoreExpense(id: string): Promise<RestoreResult> {
  return doRestore("expense", id)
}

export async function restoreMedicalCertificate(
  id: string,
): Promise<RestoreResult> {
  return doRestore("cert", id)
}

export async function restoreAffiliationCard(
  id: string,
): Promise<RestoreResult> {
  return doRestore("card", id)
}

export async function restoreEnrollment(id: string): Promise<RestoreResult> {
  return doRestore("enrollment", id)
}

export async function restoreStage(id: string): Promise<RestoreResult> {
  return doRestore("stage", id)
}

export async function restoreShowcase(id: string): Promise<RestoreResult> {
  return doRestore("showcase", id)
}

export async function restoreCostume(id: string): Promise<RestoreResult> {
  return doRestore("costume", id)
}

// ============================================================================
// HARD DELETE — cascade transaction manuale + doppia conferma type-confirm.
// IRREVERSIBILE. Audit log dettagliato. Block su entità con dati fiscali
// (Payment, TeacherCompensation) per compliance.
// ============================================================================

// ─────────────────────────────────────────────────────────────────────────
// Eliminazione definitiva: NON raggiungibile dall'interfaccia.
//
// Il tasto "Elimina definitivamente" del Cestino è stato tolto (regola del
// progetto: cestino, mai cancellazione). Le funzioni qui sotto restano per
// una richiesta di cancellazione GDPR, da eseguire a mano e con criterio:
// nessun componente le importa. Prima di ricollegarle a un tasto, rileggere
// la sezione "Sicurezza e privacy" di CLAUDE.md.
// ─────────────────────────────────────────────────────────────────────────

const COMPLIANCE_BLOCK_PAYMENT =
  "Impossibile eliminare definitivamente: esistono pagamenti collegati. " +
  "I dati fiscali devono essere conservati per legge."

const COMPLIANCE_BLOCK_COMPENSATION =
  "Impossibile eliminare definitivamente: esiste storico compensi sportivi. " +
  "I dati fiscali devono essere conservati per legge."

// Certificati e tessere: prima il file, poi la riga. Se lo Storage non toglie
// il file la voce resta nel Cestino (è l'unica traccia di dove sta il
// documento) e si può riprovare.
const FILE_NOT_REMOVED =
  "Il file non è stato tolto dall'archivio: la voce resta nel Cestino. Riprova fra qualche minuto."

// Cosa scrive l'audit del file: l'esito dello Storage, non l'intenzione.
// null = la voce non aveva nessun file
function fileRemovalAudit(removal: StorageRemoval | null) {
  return {
    hadFile: removal !== null,
    fileRemoved: (removal?.removed ?? 0) > 0,
    fileError: removal?.error ?? null,
  }
}

// I moduli firmati dei consensi che stanno per sparire, letti PRIMA della
// transazione
async function consentFilePaths(
  where: { athleteId: string } | { parentId: string },
): Promise<(string | null)[]> {
  const rows = await prisma.consent.findMany({
    where: { ...where, filePath: { not: null } },
    select: { filePath: true },
  })
  return rows.map((r) => r.filePath)
}

// …e tolti dallo Storage DOPO, solo se nessun'altra riga li punta ancora:
// lo stesso modulo può valere per una sorella (vedi shared-file.ts)
async function removeUnreferencedConsentFiles(
  removed: (string | null)[],
): Promise<StorageRemoval> {
  const paths = removed.filter((p): p is string => !!p)
  if (paths.length === 0) return { removed: 0, error: null }
  const still = await prisma.consent.findMany({
    where: { filePath: { in: paths } },
    select: { filePath: true },
  })
  return deleteConsentFiles(
    unreferencedConsentFiles(
      paths,
      still.map((r) => r.filePath),
    ),
  )
}

export async function hardDeleteAthlete(
  athleteId: string,
  confirmName: string,
): Promise<ActionResult> {
  const { userId } = await requireAdmin()

  const idParsed = uuidSchema.safeParse(athleteId)
  if (!idParsed.success) {
    return { ok: false, error: "Identificativo allieva non valido" }
  }

  try {
    const athlete = await prisma.athlete.findUnique({
      where: { id: idParsed.data },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        deletedAt: true,
      },
    })
    if (!athlete) return { ok: false, error: "Allieva non trovata" }
    if (!athlete.deletedAt) {
      return {
        ok: false,
        error: "Sposta prima nel cestino, poi elimina definitivamente",
      }
    }

    const expected = `${athlete.firstName} ${athlete.lastName}`
    if (normalizeName(confirmName) !== normalizeName(expected)) {
      return { ok: false, error: "Nome di conferma non corrisponde" }
    }

    // Tutte le rate dell'allieva, di qualunque tipo
    const ownSchedules = {
      OR: [
        { athleteId: athlete.id },
        { courseEnrollment: { athleteId: athlete.id } },
        { stageEnrollment: { athleteId: athlete.id } },
        { showcaseParticipation: { athleteId: athlete.id } },
        { costumeAssignment: { participation: { athleteId: athlete.id } } },
      ],
    } satisfies Prisma.PaymentScheduleWhereInput

    // Contano anche le rate pagate: un incasso per due sorelle porta il nome
    // di una sola
    const [paymentCount, paidScheduleCount] = await Promise.all([
      prisma.payment.count({ where: { athleteId: athlete.id } }),
      prisma.paymentSchedule.count({
        where: { AND: [ownSchedules, { paymentId: { not: null } }] },
      }),
    ])
    if (paymentCount > 0 || paidScheduleCount > 0) {
      return { ok: false, error: COMPLIANCE_BLOCK_PAYMENT }
    }

    const certs = await prisma.medicalCertificate.findMany({
      where: { athleteId: athlete.id },
      select: { filePath: true },
    })
    const consentFiles = await consentFilePaths({ athleteId: athlete.id })

    await prisma.$transaction([
      prisma.attendance.deleteMany({ where: { athleteId: athlete.id } }),
      prisma.affiliation.deleteMany({ where: { athleteId: athlete.id } }),
      prisma.insurance.deleteMany({ where: { athleteId: athlete.id } }),
      prisma.consent.deleteMany({ where: { athleteId: athlete.id } }),
      prisma.document.deleteMany({ where: { athleteId: athlete.id } }),
      prisma.athleteStatusHistory.deleteMany({
        where: { athleteId: athlete.id },
      }),
      prisma.medicalCertificate.deleteMany({
        where: { athleteId: athlete.id },
      }),
      // Prima le rate, poi quello a cui sono legate. Le chiavi esterne delle
      // rate sono ON DELETE SET NULL e il CHECK payment_schedules_one_event_chk
      // pretende esattamente un collegamento: cancellare prima l'iscrizione
      // azzera la colonna, viola il CHECK e fa saltare tutta la transazione.
      // Nessun filtro su deletedAt: qui va via tutto, anche le rate annullate.
      prisma.paymentSchedule.deleteMany({ where: ownSchedules }),
      prisma.costumeAssignment.deleteMany({
        where: { participation: { athleteId: athlete.id } },
      }),
      prisma.showcaseParticipation.deleteMany({
        where: { athleteId: athlete.id },
      }),
      prisma.stageEnrollment.deleteMany({
        where: { athleteId: athlete.id },
      }),
      prisma.courseEnrollment.deleteMany({
        where: { athleteId: athlete.id },
      }),
      prisma.athleteParent.deleteMany({ where: { athleteId: athlete.id } }),
      prisma.athlete.delete({ where: { id: athlete.id } }),
    ])

    // Storage cleanup post-transaction (file orfani recuperabili da Dashboard)
    const storage = await deleteAllMedicalCertFilesForAthlete(athlete.id)
    const cardStorage = await deleteAllAffiliationCardFilesForAthlete(
      athlete.id,
    )
    const consentStorage = await removeUnreferencedConsentFiles(consentFiles)

    await prisma.auditLog.create({
      data: {
        userId,
        action: AuditAction.HARD_DELETE_ATHLETE,
        entityType: "Athlete",
        entityId: athlete.id,
        changes: {
          name: expected,
          certFilesRemoved: storage.removed,
          certFilesError: storage.error,
          dbCertCount: certs.length,
          cardFilesRemoved: cardStorage.removed,
          cardFilesError: cardStorage.error,
          consentFilesRemoved: consentStorage.removed,
          consentFilesError: consentStorage.error,
        },
      },
    })

    revalidatePath(CESTINO_PATH)
    revalidatePath("/admin/athletes")
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mapPrismaError(error) }
  }
}

export async function hardDeleteParent(
  parentId: string,
  confirmName: string,
): Promise<ActionResult> {
  const { userId } = await requireAdmin()

  const idParsed = uuidSchema.safeParse(parentId)
  if (!idParsed.success) {
    return { ok: false, error: "Identificativo genitore non valido" }
  }

  try {
    const parent = await prisma.parent.findUnique({
      where: { id: idParsed.data },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        deletedAt: true,
        userId: true,
      },
    })
    if (!parent) return { ok: false, error: "Genitore non trovato" }
    if (!parent.deletedAt) {
      return {
        ok: false,
        error: "Sposta prima nel cestino, poi elimina definitivamente",
      }
    }

    const expected = `${parent.firstName} ${parent.lastName}`
    if (normalizeName(confirmName) !== normalizeName(expected)) {
      return { ok: false, error: "Nome di conferma non corrisponde" }
    }

    const paymentCount = await prisma.payment.count({
      where: { parentId: parent.id },
    })
    if (paymentCount > 0) {
      return { ok: false, error: COMPLIANCE_BLOCK_PAYMENT }
    }

    const consentFiles = await consentFilePaths({ parentId: parent.id })

    await prisma.$transaction([
      // Genitori finiti nel cestino prima dello sprint onboarding possono
      // avere ancora l'utente attivo: senza profilo non deve poter entrare.
      ...(parent.userId
        ? [
            prisma.user.updateMany({
              where: { id: parent.userId, role: UserRole.PARENT },
              data: { isActive: false },
            }),
          ]
        : []),
      // I consensi firmati da lui per le figlie restano (sono la prova che
      // il consenso c'era): perdono solo il firmatario. Spariscono solo
      // quelli che riguardavano lui e nessun'allieva
      prisma.consent.updateMany({
        where: { parentId: parent.id, athleteId: { not: null } },
        data: { parentId: null },
      }),
      prisma.consent.deleteMany({ where: { parentId: parent.id, athleteId: null } }),
      prisma.athleteParent.deleteMany({ where: { parentId: parent.id } }),
      prisma.parent.delete({ where: { id: parent.id } }),
    ])

    const consentStorage = await removeUnreferencedConsentFiles(consentFiles)

    await prisma.auditLog.create({
      data: {
        userId,
        action: AuditAction.HARD_DELETE_PARENT,
        entityType: "Parent",
        entityId: parent.id,
        changes: {
          name: expected,
          consentFilesRemoved: consentStorage.removed,
          consentFilesError: consentStorage.error,
        },
      },
    })

    revalidatePath(CESTINO_PATH)
    revalidatePath("/admin/parents")
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mapPrismaError(error) }
  }
}

export async function hardDeleteTeacher(
  teacherId: string,
  confirmName: string,
): Promise<ActionResult> {
  const { userId } = await requireAdmin()

  const idParsed = uuidSchema.safeParse(teacherId)
  if (!idParsed.success) {
    return { ok: false, error: "Identificativo insegnante non valido" }
  }

  try {
    const teacher = await prisma.teacher.findUnique({
      where: { id: idParsed.data },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        deletedAt: true,
        userId: true,
      },
    })
    if (!teacher) return { ok: false, error: "Insegnante non trovato" }
    if (!teacher.deletedAt) {
      return {
        ok: false,
        error: "Sposta prima nel cestino, poi elimina definitivamente",
      }
    }

    const expected = `${teacher.firstName} ${teacher.lastName}`
    if (normalizeName(confirmName) !== normalizeName(expected)) {
      return { ok: false, error: "Nome di conferma non corrisponde" }
    }

    const compensationCount = await prisma.teacherCompensation.count({
      where: { teacherId: teacher.id },
    })
    if (compensationCount > 0) {
      return { ok: false, error: COMPLIANCE_BLOCK_COMPENSATION }
    }

    await prisma.$transaction([
      ...(teacher.userId
        ? [
            prisma.user.updateMany({
              where: { id: teacher.userId, role: UserRole.TEACHER },
              data: { isActive: false },
            }),
          ]
        : []),
      // TeacherCourse ha onDelete: Cascade → si pulisce da sé alla delete
      // del Teacher. Course.teacherId è 1:N legacy nullable: lo nullifichiamo
      // prima per evitare violazione FK (default RESTRICT).
      prisma.course.updateMany({
        where: { teacherId: teacher.id },
        data: { teacherId: null },
      }),
      prisma.teacher.delete({ where: { id: teacher.id } }),
    ])

    await prisma.auditLog.create({
      data: {
        userId,
        action: AuditAction.HARD_DELETE_TEACHER,
        entityType: "Teacher",
        entityId: teacher.id,
        changes: { name: expected },
      },
    })

    revalidatePath(CESTINO_PATH)
    revalidatePath("/admin/teachers")
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mapPrismaError(error) }
  }
}

export async function hardDeleteCourse(
  courseId: string,
  confirmName: string,
): Promise<ActionResult> {
  const { userId } = await requireAdmin()

  const idParsed = uuidSchema.safeParse(courseId)
  if (!idParsed.success) {
    return { ok: false, error: "Identificativo corso non valido" }
  }

  try {
    const course = await prisma.course.findUnique({
      where: { id: idParsed.data },
      select: { id: true, name: true, deletedAt: true },
    })
    if (!course) return { ok: false, error: "Corso non trovato" }
    if (!course.deletedAt) {
      return {
        ok: false,
        error: "Sposta prima nel cestino, poi elimina definitivamente",
      }
    }

    if (normalizeName(confirmName) !== normalizeName(course.name)) {
      return { ok: false, error: "Nome di conferma non corrisponde" }
    }

    const enrollmentIds = await prisma.courseEnrollment.findMany({
      where: { courseId: course.id },
      select: { id: true },
    })
    if (enrollmentIds.length > 0) {
      const ids = enrollmentIds.map((e) => e.id)
      // Contano anche le scadenze pagate: un incasso su più scadenze (es. due
      // corsi) non indica il corso sul pagamento
      const [paymentCount, paidScheduleCount] = await Promise.all([
        prisma.payment.count({ where: { courseEnrollmentId: { in: ids } } }),
        prisma.paymentSchedule.count({
          where: { courseEnrollmentId: { in: ids }, paymentId: { not: null } },
        }),
      ])
      if (paymentCount > 0 || paidScheduleCount > 0) {
        return { ok: false, error: COMPLIANCE_BLOCK_PAYMENT }
      }
    }

    // Nota: `enrollmentIds` sopra NON filtra deletedAt, ed è voluto. Qui
    // servono tutte le iscrizioni del corso, annullate comprese: altrimenti la
    // cancellazione definitiva lascerebbe righe orfane e fallirebbe sulla FK.
    const scheduleIds = await prisma.courseSchedule.findMany({
      where: { courseId: course.id },
      select: { id: true },
    })
    const scheduleIdList = scheduleIds.map((s) => s.id)

    await prisma.$transaction([
      prisma.paymentSchedule.deleteMany({
        where: {
          courseEnrollmentId: { in: enrollmentIds.map((e) => e.id) },
        },
      }),
      prisma.attendance.deleteMany({
        where: { lesson: { scheduleId: { in: scheduleIdList } } },
      }),
      prisma.lesson.deleteMany({
        where: { scheduleId: { in: scheduleIdList } },
      }),
      prisma.courseSchedule.deleteMany({ where: { courseId: course.id } }),
      prisma.courseEnrollment.deleteMany({
        where: { courseId: course.id },
      }),
      // TeacherCourse cascade onDelete su Course delete
      prisma.course.delete({ where: { id: course.id } }),
    ])

    await prisma.auditLog.create({
      data: {
        userId,
        action: AuditAction.HARD_DELETE_COURSE,
        entityType: "Course",
        entityId: course.id,
        changes: {
          name: course.name,
          enrollmentsRemoved: enrollmentIds.length,
          schedulesRemoved: scheduleIds.length,
        },
      },
    })

    revalidatePath(CESTINO_PATH)
    revalidatePath("/admin/courses")
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mapPrismaError(error) }
  }
}

export async function hardDeleteExpense(
  expenseId: string,
  confirmDate: string, // formato yyyy-mm-dd
): Promise<ActionResult> {
  const { userId } = await requireAdmin()

  const idParsed = uuidSchema.safeParse(expenseId)
  if (!idParsed.success) {
    return { ok: false, error: "Identificativo spesa non valido" }
  }

  try {
    const expense = await prisma.expense.findUnique({
      where: { id: idParsed.data },
      select: {
        id: true,
        type: true,
        expenseDate: true,
        amountCents: true,
        deletedAt: true,
        compensationId: true,
      },
    })
    if (!expense) return { ok: false, error: "Spesa non trovata" }
    if (!expense.deletedAt) {
      return {
        ok: false,
        error: "Sposta prima nel cestino, poi elimina definitivamente",
      }
    }

    const expectedISO = expense.expenseDate.toISOString().slice(0, 10)
    if (confirmDate.trim() !== expectedISO) {
      return {
        ok: false,
        error: `Data di conferma non corrisponde (attesa ${expectedISO})`,
      }
    }

    if (expense.compensationId) {
      return { ok: false, error: COMPLIANCE_BLOCK_COMPENSATION }
    }

    await prisma.expense.delete({ where: { id: expense.id } })

    await prisma.auditLog.create({
      data: {
        userId,
        action: AuditAction.HARD_DELETE_EXPENSE,
        entityType: "Expense",
        entityId: expense.id,
        changes: {
          type: expense.type,
          date: expectedISO,
          amountCents: expense.amountCents,
        },
      },
    })

    revalidatePath(CESTINO_PATH)
    revalidatePath("/admin/expenses")
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mapPrismaError(error) }
  }
}

export async function hardDeleteMedicalCertificate(
  certId: string,
  confirmAthleteName: string,
): Promise<ActionResult> {
  const { userId } = await requireAdmin()

  const idParsed = uuidSchema.safeParse(certId)
  if (!idParsed.success) {
    return { ok: false, error: "Identificativo certificato non valido" }
  }

  try {
    const cert = await prisma.medicalCertificate.findUnique({
      where: { id: idParsed.data },
      select: {
        id: true,
        athleteId: true,
        filePath: true,
        deletedAt: true,
        athlete: { select: { firstName: true, lastName: true } },
      },
    })
    if (!cert) return { ok: false, error: "Certificato non trovato" }
    if (!cert.deletedAt) {
      return {
        ok: false,
        error: "Sposta prima nel cestino, poi elimina definitivamente",
      }
    }

    const expected = `${cert.athlete.firstName} ${cert.athlete.lastName}`
    if (normalizeName(confirmAthleteName) !== normalizeName(expected)) {
      return {
        ok: false,
        error: "Nome allieva di conferma non corrisponde",
      }
    }

    const removal = cert.filePath
      ? await deleteMedicalCertFile(cert.filePath)
      : null
    const entry = {
      userId,
      action: AuditAction.HARD_DELETE_MEDICAL_CERT,
      entityType: "MedicalCertificate",
      entityId: cert.id,
    }
    const details = {
      athleteId: cert.athleteId,
      athleteName: expected,
      ...fileRemovalAudit(removal),
    }

    if (removal?.error) {
      await prisma.auditLog.create({
        data: { ...entry, changes: { ...details, deleted: false } },
      })
      return { ok: false, error: FILE_NOT_REMOVED }
    }

    await prisma.$transaction([
      prisma.medicalCertificate.delete({ where: { id: cert.id } }),
      prisma.auditLog.create({
        data: { ...entry, changes: { ...details, deleted: true } },
      }),
    ])

    revalidatePath(CESTINO_PATH)
    revalidatePath(`/admin/athletes/${cert.athleteId}`)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mapPrismaError(error) }
  }
}
export async function hardDeleteAffiliationCard(
  cardId: string,
  confirmAthleteName: string,
): Promise<ActionResult> {
  const { userId } = await requireAdmin()

  const idParsed = uuidSchema.safeParse(cardId)
  if (!idParsed.success) {
    return { ok: false, error: "Identificativo tessera non valido" }
  }

  try {
    const card = await prisma.affiliation.findUnique({
      where: { id: idParsed.data },
      select: {
        id: true,
        athleteId: true,
        entity: true,
        cardNumber: true,
        cardYear: true,
        filePath: true,
        deletedAt: true,
        athlete: { select: { firstName: true, lastName: true } },
      },
    })
    if (!card) return { ok: false, error: "Tessera non trovata" }
    if (!card.deletedAt) {
      return {
        ok: false,
        error: "Sposta prima nel cestino, poi elimina definitivamente",
      }
    }

    const expected = `${card.athlete.firstName} ${card.athlete.lastName}`
    if (normalizeName(confirmAthleteName) !== normalizeName(expected)) {
      return { ok: false, error: "Nome allieva di conferma non corrisponde" }
    }

    const removal = card.filePath
      ? await deleteAffiliationCardFile(card.filePath)
      : null
    const entry = {
      userId,
      action: AuditAction.HARD_DELETE_CARD,
      entityType: "Affiliation",
      entityId: card.id,
    }
    const details = {
      athleteId: card.athleteId,
      athleteName: expected,
      entity: card.entity,
      cardNumber: card.cardNumber,
      cardYear: card.cardYear,
      ...fileRemovalAudit(removal),
    }

    if (removal?.error) {
      await prisma.auditLog.create({
        data: { ...entry, changes: { ...details, deleted: false } },
      })
      return { ok: false, error: FILE_NOT_REMOVED }
    }

    await prisma.$transaction([
      prisma.affiliation.delete({ where: { id: card.id } }),
      prisma.auditLog.create({
        data: { ...entry, changes: { ...details, deleted: true } },
      }),
    ])

    revalidatePath(CESTINO_PATH)
    revalidatePath("/admin/tessere")
    revalidatePath(`/admin/athletes/${card.athleteId}`)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mapPrismaError(error) }
  }
}
export async function hardDeleteEnrollment(
  enrollmentId: string,
  confirmAthleteName: string,
): Promise<ActionResult> {
  const { userId } = await requireAdmin()

  const idParsed = uuidSchema.safeParse(enrollmentId)
  if (!idParsed.success) {
    return { ok: false, error: "Identificativo iscrizione non valido" }
  }

  try {
    const enrollment = await prisma.courseEnrollment.findUnique({
      where: { id: idParsed.data },
      select: {
        id: true,
        athleteId: true,
        deletedAt: true,
        course: { select: { name: true } },
        academicYear: { select: { label: true } },
        athlete: { select: { firstName: true, lastName: true } },
      },
    })
    if (!enrollment) return { ok: false, error: "Iscrizione non trovata" }
    if (!enrollment.deletedAt) {
      return {
        ok: false,
        error: "Annulla prima l'iscrizione, poi eliminala definitivamente",
      }
    }

    const expected = `${enrollment.athlete.firstName} ${enrollment.athlete.lastName}`
    if (normalizeName(confirmAthleteName) !== normalizeName(expected)) {
      return { ok: false, error: "Nome allieva di conferma non corrisponde" }
    }

    // Stesso blocco fiscale del resto del Cestino: se c'è un incasso collegato
    // i dati restano, per legge
    const [paymentCount, paidScheduleCount] = await Promise.all([
      prisma.payment.count({ where: { courseEnrollmentId: enrollment.id } }),
      prisma.paymentSchedule.count({
        where: { courseEnrollmentId: enrollment.id, paymentId: { not: null } },
      }),
    ])
    if (paymentCount > 0 || paidScheduleCount > 0) {
      return { ok: false, error: COMPLIANCE_BLOCK_PAYMENT }
    }

    // Prima le rate, poi l'iscrizione: la FK è ON DELETE SET NULL e il CHECK
    // payment_schedules_one_event_chk non ammette una rata senza collegamento
    const [removedSchedules] = await prisma.$transaction([
      prisma.paymentSchedule.deleteMany({
        where: { courseEnrollmentId: enrollment.id },
      }),
      prisma.courseEnrollment.delete({ where: { id: enrollment.id } }),
    ])

    await prisma.auditLog.create({
      data: {
        userId,
        action: AuditAction.HARD_DELETE_ENROLLMENT,
        entityType: "CourseEnrollment",
        entityId: enrollment.id,
        changes: {
          athleteId: enrollment.athleteId,
          athleteName: expected,
          course: enrollment.course.name,
          academicYear: enrollment.academicYear.label,
          removedSchedules: removedSchedules.count,
        },
      },
    })

    revalidatePath(CESTINO_PATH)
    revalidatePath(`/admin/athletes/${enrollment.athleteId}`)
    revalidatePath("/admin/scadenze")
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mapPrismaError(error) }
  }
}
