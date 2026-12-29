"use client"

import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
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

import {
  listReminderTemplates,
  previewReminder,
  recordWhatsappReminder,
  sendReminderBatch,
  type ReminderPreview,
  type ReminderTemplateOption,
} from "../actions"

type Channel = "WHATSAPP" | "EMAIL"

const CATEGORY_LABEL: Record<string, string> = {
  SOLLECITO: "Sollecito",
  PROMEMORIA: "Promemoria",
}

interface SendReminderDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  scheduleIds: string[]
  // Quante famiglie riceveranno il messaggio: con il raggruppamento per
  // pagante le email sono una per famiglia, non una per rata
  payerCount?: number
  defaultTemplateSlug?: string
  onSent?: () => void
}

export function SendReminderDialog({
  open,
  onOpenChange,
  scheduleIds,
  payerCount,
  defaultTemplateSlug,
  onSent,
}: SendReminderDialogProps) {
  const router = useRouter()
  const [templates, setTemplates] = useState<ReminderTemplateOption[] | null>(
    null,
  )
  const [templateSlug, setTemplateSlug] = useState<string>("")
  const [preview, setPreview] = useState<ReminderPreview | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [isLoadingTemplates, startLoadingTemplates] = useActionPending()
  const [isLoadingPreview, startLoadingPreview] = useActionPending()
  const [isSending, startSending] = useActionPending()
  const [channel, setChannel] = useState<Channel>("WHATSAPP")
  // Il testo per WhatsApp è modificabile: il modello è un punto di partenza,
  // non una gabbia
  const [whatsappText, setWhatsappText] = useState("")

  useEffect(() => {
    if (!open) {
      setPreview(null)
      setPreviewError(null)
      return
    }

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

  useEffect(() => {
    if (!open || !templateSlug || scheduleIds.length === 0) return

    setPreviewError(null)
    startLoadingPreview(async () => {
      // La prima ancora da pagare: in un gruppo una rata incassata nel
      // frattempo non deve fermare le altre (l'invio la salta da sé)
      let result = await callAction(() => previewReminder(scheduleIds[0], templateSlug))
      for (const id of scheduleIds.slice(1)) {
        if (result.ok) break
        result = await callAction(() => previewReminder(id, templateSlug))
      }
      if (!result.ok) {
        setPreview(null)
        setPreviewError(result.error)
        return
      }
      const p = result.preview
      setPreview(p)
      setWhatsappText(p.whatsappText)
      // Canale predefinito: WhatsApp se c'è il numero. È il canale che
      // Giuseppina usa già con le famiglie.
      setChannel(p.recipientPhone ? "WHATSAPP" : "EMAIL")
    })
  }, [open, templateSlug, scheduleIds, startLoadingPreview])

  async function handleSend() {
    if (!templateSlug || scheduleIds.length === 0) return

    startSending(async () => {
      const response = await callAction(() => sendReminderBatch(scheduleIds, templateSlug))
      if ("failure" in response) {
        toast.error(response.error)
        return
      }
      const { sent, failed, skipped } = response.summary

      if (response.transportError && sent === 0) {
        toast.error(`Invio fallito: ${response.transportError}`)
        return
      }

      const parts: string[] = []
      if (sent > 0) parts.push(`${sent} inviate`)
      if (failed > 0) parts.push(`${failed} fallite`)
      if (skipped > 0) parts.push(`${skipped} saltate`)
      // Una rata sola saltata: si dice perché, non «1 saltate»
      const onlyReason =
        response.results.length === 1 && skipped === 1
          ? response.results[0].error
          : undefined
      const summaryText =
        onlyReason ?? (parts.join(" · ") || "Nessuna email inviata")

      if (sent > 0 && failed === 0 && skipped === 0) {
        toast.success(summaryText)
      } else if (sent > 0) {
        toast.warning(summaryText)
      } else {
        toast.error(summaryText)
      }

      onSent?.()
      onOpenChange(false)
    })
  }

  const templatesEmpty = templates !== null && templates.length === 0
  const count = scheduleIds.length
  const families = payerCount ?? count
  // WhatsApp si manda a una famiglia per volta: il gruppo è solo per email
  const isBulk = count > 1
  const activeChannel: Channel = isBulk ? "EMAIL" : channel

  function openWhatsapp() {
    const scheduleId = scheduleIds[0]
    if (!scheduleId) return
    // La traccia parte qui e non aspetta: il link si apre comunque, e la
    // riga si aggiorna quando il server ha registrato
    void callAction(() => recordWhatsappReminder(scheduleId)).then((result) => {
      // Rifiutata: la rata è stata incassata mentre il messaggio era aperto.
      // La chat è già davanti, il messaggio no: si avvisa di non mandarlo.
      if (isConnectionFailure(result)) {
        toast.error("Connessione assente o lenta: il sollecito può non risultare nello storico.")
      } else if (!result.ok) toast.error(`${result.error} Non mandare il messaggio.`)
      router.refresh()
    })
    onSent?.()
    onOpenChange(false)
  }

  const templateSelect = (
    <div className="space-y-2">
      <Label htmlFor="template-select">Template</Label>
      {isLoadingTemplates && templates === null ? (
        <Skeleton className="h-10 w-full" />
      ) : templatesEmpty ? (
        <div className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
          Nessun template attivo. Crea un template in Impostazioni.
        </div>
      ) : (
        <Select
          value={templateSlug}
          onValueChange={setTemplateSlug}
          disabled={isSending}
        >
          <SelectTrigger id="template-select">
            <SelectValue placeholder="Seleziona template" />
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
          ? `Una email per famiglia, con l'elenco delle rate: ${families} ${families === 1 ? "famiglia" : "famiglie"} per ${count} scadenze.`
          : activeChannel === "WHATSAPP"
            ? "Si apre WhatsApp con il messaggio già scritto: l'invio lo fai tu."
            : "Verrà inviata 1 email al contatto della famiglia."
      }
      isBulk={isBulk}
      channel={channel}
      onChannelChange={setChannel}
      preview={preview}
      previewError={previewError}
      isLoadingPreview={isLoadingPreview}
      whatsappText={whatsappText}
      onWhatsappTextChange={setWhatsappText}
      onWhatsappOpened={openWhatsapp}
      onSendEmail={handleSend}
      isSending={isSending}
      canSendEmail={
        !!templateSlug && !templatesEmpty && count > 0 && !previewError
      }
      sendLabel={families === 1 ? "Invia email" : `Invia ${families} email`}
      beforePreview={templateSelect}
    />
  )
}
