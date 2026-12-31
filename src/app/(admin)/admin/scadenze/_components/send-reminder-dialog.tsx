"use client"

import { useRouter } from "next/navigation"
import { useEffect, useMemo, useRef, useState } from "react"
import { toast } from "sonner"

import { TwoChannelReminderDialog } from "@/components/reminders/two-channel-dialog"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { callAction, isConnectionFailure } from "@/lib/actions/call-action"
import { useActionPending } from "@/lib/actions/use-action-pending"
import { composeReminder } from "@/lib/scadenze/reminder-message"

import {
  listReminderTemplates,
  loadReminder,
  recordWhatsappReminder,
  sendReminderBatch,
  type ReminderPreselect,
  type ReminderSetup,
  type ReminderTemplateOption,
} from "../actions"
import { ReminderRates } from "./reminder-rates"

type Channel = "WHATSAPP" | "EMAIL"

const CATEGORY_LABEL: Record<string, string> = {
  SOLLECITO: "Sollecito",
  PROMEMORIA: "Promemoria",
}

interface SendReminderDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  scheduleIds: string[]
  // Dalla riga di una rata: tutta la famiglia già spuntata
  preselect?: ReminderPreselect
  defaultTemplateSlug?: string
  onSent?: () => void
}

export function SendReminderDialog({
  open,
  onOpenChange,
  scheduleIds,
  preselect = "FAMILY",
  defaultTemplateSlug,
  onSent,
}: SendReminderDialogProps) {
  const router = useRouter()
  const [templates, setTemplates] = useState<ReminderTemplateOption[] | null>(
    null,
  )
  const [templateSlug, setTemplateSlug] = useState<string>("")
  const [setup, setSetup] = useState<ReminderSetup | null>(null)
  const [setupError, setSetupError] = useState<string | null>(null)
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [isLoadingSetup, startLoadingSetup] = useActionPending()
  const [isLoadingTemplates, startLoadingTemplates] = useActionPending()
  const [isSending, startSending] = useActionPending()
  const [channel, setChannel] = useState<Channel>("WHATSAPP")
  // Il testo per WhatsApp è modificabile: il modello è un punto di partenza,
  // non una gabbia. null finché non si tocca
  const [editedText, setEditedText] = useState<string | null>(null)
  const recordingRef = useRef(false)
  // Messaggio già aperto in WhatsApp ma da non mandare. Sta nel pannello e non
  // in un toast: si legge tornando da WhatsApp, e non copre i tasti
  const [doNotSend, setDoNotSend] = useState<string | null>(null)

  // Chiudendo si dimentica tutto: la prossima apertura non mostra la famiglia
  // di prima
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (!open) {
      setSetup(null)
      setSetupError(null)
      setEditedText(null)
      setDoNotSend(null)
    }
  }

  useEffect(() => {
    if (!open) return

    startLoadingTemplates(async () => {
      const loaded = await callAction(async () => ({
        ok: true as const,
        list: await listReminderTemplates(),
      }))
      if (!loaded.ok) {
        toast.error(loaded.error)
        return
      }
      const { list } = loaded
      setTemplates(list)

      const initial =
        (defaultTemplateSlug &&
          list.find((t) => t.slug === defaultTemplateSlug)?.slug) ||
        list[0]?.slug ||
        ""
      setTemplateSlug(initial)
    })
  }, [open, defaultTemplateSlug, startLoadingTemplates])

  function load(ids: string[], mode: ReminderPreselect) {
    startLoadingSetup(async () => {
      setSetupError(null)
      const result = await callAction(() => loadReminder(ids, mode))
      if (!result.ok) {
        setSetup(null)
        setSetupError(result.error)
        return
      }
      const next = result.setup
      setSetup(next)
      setEditedText(null)
      setChecked(new Set(next.kind === "FAMILY" ? next.checkedIds : []))
      // Canale predefinito: WhatsApp se c'è il numero. È il canale che
      // Giuseppina usa già con le famiglie.
      setChannel(next.family?.recipientPhone ? "WHATSAPP" : "EMAIL")
    })
  }

  // Una stringa e non l'array: chi apre il pannello può rifarlo a ogni render
  const idsKey = scheduleIds.join(",")
  useEffect(() => {
    if (!open || !idsKey) return
    load(idsKey.split(","), preselect)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `load` cambia a ogni render
  }, [open, idsKey, preselect])

  // WhatsApp si manda a una famiglia per volta: il gruppo è solo per email
  const isBulk = setup?.kind === "GROUP"
  const family = setup?.family ?? null
  const template = templates?.find((t) => t.slug === templateSlug) ?? null
  const chosen = useMemo(
    () =>
      isBulk
        ? (family?.rates ?? [])
        : (family?.rates.filter((r) => checked.has(r.scheduleId)) ?? []),
    [family, isBulk, checked],
  )
  // Lo stesso testo che compone l'invio, con le rate scelte adesso
  const message = useMemo(
    () =>
      template && family && chosen.length > 0
        ? composeReminder(template, family.recipientName, chosen)
        : null,
    [template, family, chosen],
  )
  const previewError =
    setupError ??
    (setup && isBulk && !family
      ? "Nessuna delle famiglie scelte può ricevere l'email."
      : setup && chosen.length === 0
        ? "Scegli almeno una rata."
        : null)

  // Rate o modello cambiati: il messaggio si riscrive, o il totale sarebbe
  // quello di prima
  function rewriteMessage() {
    if (editedText !== null) {
      toast.info("Messaggio riscritto: le tue modifiche al testo non ci sono più.")
    }
    setEditedText(null)
  }

  function toggleRate(scheduleId: string, on: boolean) {
    const next = new Set(checked)
    if (on) next.add(scheduleId)
    else next.delete(scheduleId)
    setChecked(next)
    rewriteMessage()
  }

  const idsToSend = isBulk ? scheduleIds : chosen.map((r) => r.scheduleId)

  async function handleSend() {
    if (!templateSlug || idsToSend.length === 0) return

    startSending(async () => {
      const response = await callAction(() => sendReminderBatch(idsToSend, templateSlug))
      if ("failure" in response) {
        toast.error(response.error)
        return
      }
      if (response.quotaError) {
        toast.error(response.quotaError, { duration: 15_000 })
        return
      }
      const { sent, failed } = response.emails
      const { skipped } = response.summary

      if (response.transportError && sent === 0) {
        toast.error(`Invio fallito: ${response.transportError}`)
        return
      }

      const parts: string[] = []
      if (sent > 0) {
        parts.push(sent === 1 ? "1 email inviata" : `${sent} email inviate`)
      }
      if (failed > 0) parts.push(`Non partita: ${response.failedNames}`)
      if (response.leftOut) parts.push(`Restano fuori: ${response.leftOut}`)
      // Una rata sola saltata: si dice perché
      const onlyReason =
        response.results.length === 1 && skipped === 1
          ? response.results[0].error
          : undefined
      const summaryText =
        onlyReason ?? (parts.join(" · ") || "Nessuna email inviata")

      if (sent > 0 && failed === 0 && skipped === 0) {
        toast.success(summaryText)
      } else if (sent > 0) {
        // Ci sono dei nomi da leggere: quattro secondi non bastano
        toast.warning(summaryText, { duration: 15_000 })
      } else {
        toast.error(summaryText, { duration: 15_000 })
      }

      router.refresh()
      onSent?.()
      onOpenChange(false)
    })
  }

  const templatesEmpty = templates !== null && templates.length === 0
  const emails = setup?.kind === "GROUP" ? setup.emails : 1
  const activeChannel: Channel = isBulk ? "EMAIL" : channel

  function openWhatsapp() {
    if (recordingRef.current) return
    recordingRef.current = true
    setDoNotSend(null)
    // La traccia parte qui e non aspetta: il link si apre comunque, e la
    // riga si aggiorna quando il server ha registrato
    void callAction(() => recordWhatsappReminder(idsToSend)).then((result) => {
      recordingRef.current = false
      router.refresh()
      // Rifiutata: una rata è stata incassata mentre il messaggio era aperto.
      // La chat è già davanti, il messaggio no: si avvisa di non mandarlo, e
      // qui resta quello giusto.
      if (!isConnectionFailure(result) && !result.ok) {
        setDoNotSend(result.error)
        load(idsToSend, "GIVEN")
        return
      }
      if (isConnectionFailure(result)) {
        toast.error("Connessione assente o lenta: il sollecito può non risultare nello storico.")
      }
      onSent?.()
      onOpenChange(false)
    })
  }

  const templateSelect = (
    <div className="space-y-2">
      <Label htmlFor="template-select">Testo da mandare</Label>
      {isLoadingTemplates && templates === null ? (
        <Skeleton className="h-10 w-full" />
      ) : templatesEmpty ? (
        <div className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
          Nessun testo in uso: attivane uno in Testi delle email.
        </div>
      ) : (
        <Select
          value={templateSlug}
          onValueChange={(slug) => {
            setTemplateSlug(slug)
            rewriteMessage()
          }}
          disabled={isSending}
        >
          <SelectTrigger id="template-select">
            <SelectValue placeholder="Scegli il testo" />
          </SelectTrigger>
          <SelectContent>
            {templates?.map((t) => (
              <SelectItem key={t.slug} value={t.slug}>
                <span className="flex items-center gap-2">
                  <span className="text-xs rounded bg-muted px-1.5 py-0.5 text-muted-foreground">
                    {CATEGORY_LABEL[t.category] ?? t.category}
                  </span>
                  {t.name}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  )

  // La forma (due canali, anteprima, testo per WhatsApp) è condivisa con la
  // richiesta del certificato: qui restano i modelli e l'invio dei solleciti
  return (
    <TwoChannelReminderDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Sollecita"
      description={
        isBulk
          ? "Una email per famiglia, con l'elenco delle rate scelte."
          : activeChannel === "WHATSAPP"
            ? "Un messaggio per la famiglia, con le rate spuntate. L'invio su WhatsApp lo fai tu."
            : "Una email alla famiglia, con le rate spuntate."
      }
      isBulk={isBulk}
      channel={channel}
      onChannelChange={setChannel}
      preview={
        family && message
          ? {
              ...family,
              athleteName: message.athleteNames,
              subject: message.subject,
              bodyHtml: message.bodyHtml,
            }
          : null
      }
      previewError={previewError}
      previewLabel={isBulk ? "Anteprima (prima famiglia)" : "Anteprima"}
      isLoadingPreview={isLoadingSetup || isLoadingTemplates}
      whatsappText={editedText ?? message?.whatsappText ?? ""}
      onWhatsappTextChange={setEditedText}
      textEdited={editedText !== null}
      onWhatsappOpened={openWhatsapp}
      onSendEmail={handleSend}
      isSending={isSending}
      canSendEmail={
        message !== null &&
        !previewError &&
        !isLoadingSetup &&
        (isBulk ? emails > 0 : Boolean(family?.recipientEmail))
      }
      sendLabel={isBulk ? `Invia ${emails} email` : "Invia email"}
      beforePreview={
        <>
          {doNotSend ? (
            <p
              role="alert"
              className="rounded-md border border-status-block-border bg-status-block-bg px-3 py-2 text-sm text-status-block"
            >
              {doNotSend}{" "}
              <span className="font-medium">
                Non mandare il messaggio aperto in WhatsApp
              </span>
              {setup ? ": qui sotto c'è quello aggiornato." : "."}
            </p>
          ) : setup?.leftOut ? (
            <p
              data-slot="reminder-left-out"
              className="rounded-md border border-status-fix-border bg-status-fix-bg px-3 py-2 text-sm text-status-fix"
            >
              <span className="font-medium">Restano fuori:</span>{" "}
              {setup.leftOut}
            </p>
          ) : null}
          {setup?.kind === "GROUP" && setup.notChosen ? (
            <p className="rounded-md border px-3 py-2 text-sm text-muted-foreground">
              Hanno altre rate in ritardo, non scelte: {setup.notChosen}
            </p>
          ) : null}
          {setup?.kind === "FAMILY" ? (
            <ReminderRates
              rates={setup.family.rates}
              checked={checked}
              disabled={isSending || isLoadingSetup}
              onToggle={toggleRate}
            />
          ) : isLoadingSetup ? (
            <Skeleton className="h-28 w-full" />
          ) : null}
          {templateSelect}
        </>
      }
    />
  )
}
