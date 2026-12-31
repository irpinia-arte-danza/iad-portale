import { notFound } from "next/navigation"

import { ScrollTarget } from "@/components/scroll-target"
import { athleteStatusStrip } from "@/lib/athletes/athlete-status"
import { parseAthleteTab, type AthleteTabId } from "@/lib/athletes/athlete-tabs"
import { athleteSetupChecklist } from "@/lib/athletes/setup-checklist"
import { getAccessStatus, getDifferentLoginEmail } from "@/lib/auth/access-status"
import { athleteAccessEligibility } from "@/lib/auth/athlete-access"
import { paidMonths } from "@/lib/fees/already-paid-months"
import { getCertRequestSummaries } from "@/lib/medical-certificates/request-status"
import { prisma } from "@/lib/prisma"
import { loadReminderSummaries } from "@/lib/scadenze/reminder-traces"
import { consentSigners } from "@/lib/schemas/consent"
import { DAY_OF_WEEK_LABELS } from "@/lib/schemas/course-schedule"
import { computeAge } from "@/lib/utils/date-helpers"
import { scheduleNote, scheduleStateOn } from "@/lib/schedules/schedule-validity"
import { todayDateOnly } from "@/lib/utils/date-only"
import { formatDateShort } from "@/lib/utils/format"

import { EmailLogTable } from "../../../_components/email-log/table"
import { getAthleteEmailLog } from "../../../_components/email-log/queries"
import { ResourceContent } from "../../../_components/resource-content"
import { ResourceHeader } from "../../../_components/resource-header"
import {
  listAthletesWithRelations,
  listOpenSchedulesByAthlete,
} from "../../../payments/queries"
import { AthleteAnagraficaDisplay } from "../../_components/athlete-anagrafica-display"
import { AthleteHeaderActions } from "../../_components/athlete-header-actions"
import { EnrollmentsSection } from "../../_components/enrollments-section"
import { GuardianListSection } from "../../_components/guardian-list-section"
import { ScheduleSettleProvider } from "../../_components/schedule-settle-provider"
import { SchedulesSection } from "../../_components/schedules-section"
import {
  getAthleteById,
  getAthleteForPDF,
  getAthleteRecentPayments,
} from "../../queries"
import { AthleteAccessSection } from "./athlete-access-section"
import { AthleteOverview } from "./athlete-overview"
import { AthletePanelSheet } from "./athlete-panel-sheet"
import { AthletePayerRow } from "./athlete-payer-row"
import { AthleteTabs } from "./athlete-tabs"
import { AthleteStatusStrip } from "./athlete-status-strip"
import { fullName, listName } from "@/lib/utils/person-name"

import { ConsentsSection } from "./consents-section"
import { EndasCardSection } from "./endas-card-section"
import { MedicalCertSection } from "./medical-cert-section"
import {
  CARD_SECTION_ID,
  SetupChecklistCard,
} from "./setup-checklist-card"

// ─────────────────────────────────────────────────────────────────────────
// La scheda allieva, una sola.
//
// La usano la pagina (/admin/athletes/{id}) e il pannello laterale che si
// apre da Scadenze e Certificati: stesso componente, stessi dati, stesse
// sezioni. Cambia solo la cornice — la pagina ha il percorso e il titolo
// grande, il pannello un'intestazione compatta con "Apri la scheda intera".
//
// Dentro il pannello (640 px) le griglie a più colonne tornano a una: lo fa
// la variante `in-panel:` di Tailwind (globals.css), non una copia dei
// componenti.
// ─────────────────────────────────────────────────────────────────────────

interface AthleteCardProps {
  athleteId: string
  // Il valore di ?tab=, non ancora validato
  tab: string | undefined
  variant: "page" | "panel"
}

export async function AthleteCard({ athleteId, tab: rawTab, variant }: AthleteCardProps) {
  const resolvedParams = { id: athleteId }
  const tab: AthleteTabId = parseAthleteTab(rawTab)

  const [
    athlete,
    athleteForPDF,
    activeCourses,
    currentAcademicYear,
    athletesForPaymentForm,
    emailLog,
    openSchedulesByAthlete,
    recentPayments,
    certRequests,
  ] = await Promise.all([
    getAthleteById(resolvedParams.id),
    getAthleteForPDF(resolvedParams.id),
    prisma.course.findMany({
      where: { isActive: true, deletedAt: null },
      select: {
        id: true,
        name: true,
        type: true,
        monthlyFeeCents: true,
      },
      orderBy: { name: "asc" },
    }),
    prisma.academicYear.findFirst({
      where: { isCurrent: true },
      select: {
        id: true,
        label: true,
        startDate: true,
        monthlyRenewalDay: true,
        associationFeeCents: true,
      },
    }),
    listAthletesWithRelations(),
    getAthleteEmailLog(resolvedParams.id),
    listOpenSchedulesByAthlete(resolvedParams.id),
    getAthleteRecentPayments(resolvedParams.id, 3),
    getCertRequestSummaries([resolvedParams.id]),
  ])

  if (!athlete) {
    notFound()
  }

  // Nome Cognome: nel titolo di una scheda si sta guardando una persona,
  // non la si sta cercando in un elenco ordinato per cognome
  const nome = fullName(athlete)

  // Stessa regola che applica il motore dell'invito: la sezione compare solo
  // dove l'accesso si può davvero dare
  const canHaveOwnAccess = athleteAccessEligibility({
    dateOfBirth: athlete.dateOfBirth,
    linkedParents: athlete.parentRelations.length,
  }).ok
  // Cosa manca perché la scheda sia a posto: genitore, email, corso,
  // certificato, tessera. Il passo del genitore assorbe l'avviso che prima
  // stava qui da solo.
  const setupSteps = athleteSetupChecklist(
    {
      status: athlete.status,
      dateOfBirth: athlete.dateOfBirth,
      email: athlete.email,
      linkedParents: athlete.parentRelations.length,
      parents: athlete.parentRelations,
      details: athlete,
      enrollments: athlete.enrollments.map((e) => ({
        academicYearId: e.academicYearId,
        withdrawalDate: e.withdrawalDate,
        deletedAt: e.deletedAt,
      })),
      certificates: athlete.medicalCertificates.map((c) => ({
        issueDate: c.issueDate,
        expiryDate: c.expiryDate,
        createdAt: c.createdAt,
      })),
      cards: athlete.affiliations.map((c) => ({
        entity: c.entity,
        cardYear: c.cardYear,
        expiryDate: c.expiryDate,
        createdAt: c.createdAt,
      })),
      consents: athlete.consents
        .filter((c) => c.deletedAt === null)
        .map((c) => ({ type: c.type })),
    },
    { currentAcademicYear },
  )

  // Sottotitolo: quanti anni, che corso fa, da quando è iscritta quest'anno
  const currentEnrollments = athlete.enrollments.filter(
    (e) => e.academicYearId === currentAcademicYear?.id && !e.withdrawalDate,
  )
  const age = computeAge(athlete.dateOfBirth)
  const subtitle = [
    age !== null ? `${age} anni` : null,
    currentEnrollments.map((e) => e.course.name).join(" · ") || null,
    currentEnrollments[0]
      ? `iscritta il ${formatDateShort(currentEnrollments[0].enrollmentDate)}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ")

  // Tutte le rate dell'allieva: mensili dei corsi e contributo di iscrizione
  const allSchedules = [
    ...athlete.paymentSchedules,
    ...athlete.enrollments.flatMap((e) => e.paymentSchedules),
  ]
  const reminders = await loadReminderSummaries(allSchedules.map((s) => s.id))
  const status = athleteStatusStrip({
    certificates: athlete.medicalCertificates,
    cards: athlete.affiliations,
    schedules: allSchedules,
    currentAcademicYear,
  })

  // Chi paga: il pagante, poi il contatto, poi il primo collegato. Senza
  // genitori, una maggiorenne paga per sé (vedi #35).
  const payerRelation =
    athlete.parentRelations.find((r) => r.isPrimaryPayer) ??
    athlete.parentRelations.find((r) => r.isPrimaryContact) ??
    athlete.parentRelations[0] ??
    null
  const isAdult = age !== null && age >= 18
  const payer = payerRelation
    ? {
        name: `${payerRelation.parent.lastName} ${payerRelation.parent.firstName}`,
        phone: payerRelation.parent.phone,
        email: payerRelation.parent.email,
        isAthlete: false,
        parentId: payerRelation.parent.id,
      }
    : isAdult
      ? {
          name: nome,
          phone: athlete.phone,
          email: athlete.email,
          isAthlete: true,
          parentId: null,
        }
      : null

  const openSchedules = openSchedulesByAthlete[athlete.id] ?? []

  // I due blocchi della colonna di destra della panoramica, costruiti qui
  // perché i dati arrivano dal server
  const checklistCard = (
    <SetupChecklistCard
      steps={setupSteps}
      // Chi si è ritirata non ha passi, e senza anno corrente corso e tessera
      // non si controllano: in quei casi «completa» non si può dire
      canBeComplete={
        athlete.status !== "WITHDRAWN" && currentAcademicYear !== null
      }
      signers={consentSigners(athlete, isAdult)}
      compact
      athlete={athlete}
      linkedParents={athlete.parentRelations.length}
      course={{
        activeCourses,
        currentAcademicYear,
        hasAssociationFee: athlete.paymentSchedules.some(
          (s) => s.academicYearId === currentAcademicYear?.id,
        ),
        enrolledCourseIds: athlete.enrollments
          .filter((e) => e.academicYearId === currentAcademicYear?.id)
          .map((e) => e.courseId),
        paidMonths: paidMonths(
          athlete.enrollments.filter(
            (e) => e.academicYearId === currentAcademicYear?.id,
          ),
        ),
      }}
    />
  )

  const today = todayDateOnly()
  const coursesOfTheYear =
    currentEnrollments.length === 0 ? (
      <p className="text-sm text-muted-foreground">
        Nessuna iscrizione per l&apos;anno corrente.
      </p>
    ) : (
      <ul className="space-y-2">
        {currentEnrollments.map((e) => {
          // Quelli già finiti no: il corso ha cambiato orario
          const schedules = e.course.schedules.filter(
            (sch) => scheduleStateOn(sch, today) !== "ended",
          )
          return (
            <li key={e.id} className="rounded-md border p-3">
              <p className="text-sm font-medium">{e.course.name}</p>
              <p className="text-xs text-muted-foreground">
                {schedules.length > 0
                  ? schedules
                      .map((sch) => {
                        const note = scheduleNote(sch, schedules, today)
                        return `${DAY_OF_WEEK_LABELS[sch.dayOfWeek] ?? "—"} ${sch.startTime}–${sch.endTime}${note ? ` (${note})` : ""}${sch.location ? ` · ${sch.location}` : ""}`
                      })
                      .join(" · ")
                  : "Orario non impostato"}
              </p>
            </li>
          )
        })}
      </ul>
    )

  const accessStatus = canHaveOwnAccess
    ? await getAccessStatus("ATHLETE", {
        id: athlete.id,
        email: athlete.email,
        userId: athlete.userId,
      })
    : null
  const loginEmail = canHaveOwnAccess
    ? await getDifferentLoginEmail(athlete)
    : null

  return (
    // Il dialog di incasso sta qui, fuori da tutto: lo aprono l'intestazione
    // e le righe delle rate, e non deve smontarsi quando la pagina cambia
    <ScheduleSettleProvider
      athletesForPaymentForm={athletesForPaymentForm}
      openSchedulesByAthlete={openSchedulesByAthlete}
    >
      <CardFrame
        variant={variant}
        title={nome}
        subtitle={subtitle || undefined}
        actions={
          <AthleteHeaderActions
            athlete={athlete}
            linkedParents={athlete.parentRelations.length}
            pdf={
              athleteForPDF
                ? { data: athleteForPDF.athlete, brand: athleteForPDF.brand }
                : null
            }
            openSchedules={openSchedules.map((s) => ({
              id: s.id,
              feeType: s.feeType,
              courseEnrollmentId: null,
              courseName: s.description,
              dueDate: s.dueDate,
              amountCents: s.amountCents,
            }))}
          />
        }
      >
        <div className="flex flex-col gap-6">
          <AthleteStatusStrip
            athleteId={athlete.id}
            athleteName={listName(athlete)}
            certificate={status.certificate}
            contributions={status.contributions}
            card={status.card}
          />
          <AthletePayerRow athleteId={athlete.id} payer={payer} />

          <AthleteTabs
            value={tab}
            panels={{
              panoramica: (
                <AthleteOverview
                  athlete={{
                    id: athlete.id,
                    firstName: athlete.firstName,
                    lastName: athlete.lastName,
                  }}
                  openSchedules={openSchedules}
                  reminders={reminders}
                  recentPayments={recentPayments}
                  checklist={checklistCard}
                  courses={coursesOfTheYear}
                />
              ),
              contributi: (
                <SchedulesSection
                  enrollments={athlete.enrollments}
                  associationSchedules={athlete.paymentSchedules}
                  reminders={reminders}
                />
              ),
              corsi: (
                <EnrollmentsSection
                  athleteId={athlete.id}
                  athleteFirstName={athlete.firstName}
                  enrollments={athlete.enrollments}
                  activeCourses={activeCourses}
                  currentAcademicYear={currentAcademicYear}
                  hasAssociationFee={athlete.paymentSchedules.some(
                    (s) => s.academicYearId === currentAcademicYear?.id,
                  )}
                />
              ),
              documenti: (
                <div className="flex flex-col gap-6">
                  <MedicalCertSection
                    athleteId={athlete.id}
                    athleteName={listName(athlete)}
                    certificates={athlete.medicalCertificates}
                    lastRequest={certRequests[resolvedParams.id]}
                  />
                  <ScrollTarget id={CARD_SECTION_ID}>
                    <EndasCardSection
                      athleteId={athlete.id}
                      entity="ENDAS"
                      cards={athlete.affiliations.filter(
                        (c) => c.entity === "ENDAS",
                      )}
                    />
                  </ScrollTarget>
                  <ConsentsSection
                    athleteId={athlete.id}
                    consents={athlete.consents}
                    signers={consentSigners(athlete, isAdult)}
                  />
                </div>
              ),
              anagrafica: (
                <div className="flex flex-col gap-6">
                  {/* Codice fiscale e residenza stanno qui, non in prima
                      schermata: servono di rado e sono dati di una minore */}
                  <AthleteAnagraficaDisplay athlete={athlete} />
                  <GuardianListSection
                    athleteId={athlete.id}
                    parentRelations={athlete.parentRelations}
                    dateOfBirth={athlete.dateOfBirth}
                    hasOwnAccess={athlete.userId !== null}
                  />
                  {accessStatus ? (
                    <AthleteAccessSection
                      athleteId={athlete.id}
                      status={accessStatus}
                      loginEmail={loginEmail}
                      email={athlete.email}
                    />
                  ) : null}
                </div>
              ),
              email: (
                <EmailLogTable
                  title="Storico email"
                  description="Tutte le email inviate relative a questa allieva, in ordine cronologico."
                  logs={emailLog}
                />
              ),
            }}
          />
        </div>
      </CardFrame>
    </ScheduleSettleProvider>
  )
}

// La cornice: l'unica cosa che cambia fra pagina e pannello
function CardFrame({
  variant,
  title,
  subtitle,
  actions,
  children,
}: {
  variant: "page" | "panel"
  title: string
  subtitle: string | undefined
  actions: React.ReactNode
  children: React.ReactNode
}) {
  if (variant === "page") {
    return (
      <>
        <ResourceHeader
          breadcrumbs={[
            { label: "Allieve", href: "/admin/athletes" },
            { label: title },
          ]}
          title={title}
          description={subtitle}
          action={actions}
        />
        <ResourceContent>{children}</ResourceContent>
      </>
    )
  }

  return (
    <AthletePanelSheet
      title={title}
      subtitle={subtitle}
      actions={actions}
    >
      {children}
    </AthletePanelSheet>
  )
}
