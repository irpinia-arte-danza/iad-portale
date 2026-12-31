"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import type { EmailTemplate } from "@prisma/client"
import { ArrowLeft, RotateCcw } from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"

import { UnsavedChangesGuard } from "@/components/forms/unsaved-changes-guard"
import { useBeforeUnloadGuard } from "@/lib/hooks/use-dirty-form"
import {
  exampleVars,
  markUnknownPlaceholders,
  templateProblem,
  templateVariables,
} from "@/lib/resend/template-catalog"
import { originalTemplate } from "@/lib/resend/template-originals"
import { sentOnWhatsapp } from "@/lib/resend/template-usage"
import { htmlToPlainText } from "@/lib/scadenze/reminder-text"
import {
  substituteVariables,
  substituteVariablesHtml,
} from "@/lib/resend/template-vars"
import { EmailHtmlPreview } from "@/components/email-html-preview"
import { callAction } from "@/lib/actions/call-action"
import { useActionPending } from "@/lib/actions/use-action-pending"

import { StickySaveBar } from "../../../settings/_components/sticky-save-bar"
import { updateEmailTemplate } from "../../actions"

const CATEGORY_LABEL: Record<string, string> = {
  SOLLECITO: "Sollecito",
  PROMEMORIA: "Promemoria",
  BENVENUTO: "Benvenuto",
  CONFERMA: "Conferma",
  COMUNICAZIONE: "Comunicazione",
}

const CATEGORY_CLASS: Record<string, string> = {
  SOLLECITO:
    "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-400",
  PROMEMORIA:
    "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  BENVENUTO:
    "border-green-500/40 bg-green-500/10 text-green-700 dark:text-green-400",
  CONFERMA:
    "border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-400",
  COMUNICAZIONE:
    "border-gray-500/40 bg-gray-500/10 text-gray-700 dark:text-gray-400",
}

type ActiveField = "subject" | "html" | "text"

interface TemplateEditorProps {
  template: EmailTemplate
}

export function TemplateEditor({ template }: TemplateEditorProps) {
  const router = useRouter()
  const [isPending, startTransition] = useActionPending()

  const initial = useMemo(
    () => ({
      subject: template.subject,
      bodyHtml: template.bodyHtml,
      bodyText: template.bodyText ?? "",
      isActive: template.isActive,
    }),
    [template],
  )

  const [subject, setSubject] = useState(initial.subject)
  const [bodyHtml, setBodyHtml] = useState(initial.bodyHtml)
  const [bodyText, setBodyText] = useState(initial.bodyText)
  const [isActive, setIsActive] = useState(initial.isActive)
  const [activeField, setActiveField] = useState<ActiveField>("html")

  const subjectRef = useRef<HTMLInputElement>(null)
  const htmlRef = useRef<HTMLTextAreaElement>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)

  const isDirty =
    subject !== initial.subject ||
    bodyHtml !== initial.bodyHtml ||
    bodyText !== initial.bodyText ||
    isActive !== initial.isActive

  useBeforeUnloadGuard(isDirty)

  const variables = useMemo(() => templateVariables(template), [template])
  const original = originalTemplate(template.slug)
  const onWhatsapp = sentOnWhatsapp(template)

  const preview = useMemo(() => {
    const vars = exampleVars(template)
    const html = substituteVariablesHtml(
      markUnknownPlaceholders(bodyHtml, template),
      vars,
    )
    return {
      subject: substituteVariables(markUnknownPlaceholders(subject, template), vars),
      // Stessa sostituzione dell'invio vero: i valori passano per l'escape
      bodyHtml: html,
      // Vuoto: su WhatsApp va il testo dell'email, come nell'invio vero
      bodyText: bodyText.trim()
        ? substituteVariables(markUnknownPlaceholders(bodyText, template), vars)
        : htmlToPlainText(html),
    }
  }, [template, subject, bodyHtml, bodyText])

  const problem = templateProblem({ subject, bodyHtml, bodyText }, template)

  // Le due versioni sono due testi: cambiarne una lascia l'altra com'era. Se
  // WhatsApp è vuoto segue l'email, e non c'è niente da avvisare.
  const emailChanged = subject !== initial.subject || bodyHtml !== initial.bodyHtml
  const whatsappChanged = bodyText !== initial.bodyText
  // Tornate tutte e due al testo di partenza: dicono la stessa cosa
  const bothOriginal =
    original !== null &&
    subject === original.subject &&
    bodyHtml === original.bodyHtml &&
    bodyText === (original.bodyText ?? "")
  const onlyOneChanged = bothOriginal
    ? null
    : emailChanged && !whatsappChanged && bodyText.trim()
      ? "Hai cambiato solo l'email. Il messaggio WhatsApp è ancora quello di prima."
      : whatsappChanged && !emailChanged
        ? "Hai cambiato solo il messaggio WhatsApp. L'email è ancora quella di prima."
        : null

  const insertVariable = useCallback(
    (varName: string) => {
      const token = `{${varName}}`

      if (activeField === "subject") {
        const el = subjectRef.current
        if (!el) return
        const start = el.selectionStart ?? el.value.length
        const end = el.selectionEnd ?? el.value.length
        const next = el.value.slice(0, start) + token + el.value.slice(end)
        setSubject(next)
        requestAnimationFrame(() => {
          el.focus()
          const pos = start + token.length
          el.setSelectionRange(pos, pos)
        })
        return
      }

      const el = activeField === "html" ? htmlRef.current : textRef.current
      if (!el) return
      const start = el.selectionStart ?? el.value.length
      const end = el.selectionEnd ?? el.value.length
      const next = el.value.slice(0, start) + token + el.value.slice(end)
      if (activeField === "html") {
        setBodyHtml(next)
      } else {
        setBodyText(next)
      }
      requestAnimationFrame(() => {
        el.focus()
        const pos = start + token.length
        el.setSelectionRange(pos, pos)
      })
    },
    [activeField],
  )

  function handleDiscard() {
    setSubject(initial.subject)
    setBodyHtml(initial.bodyHtml)
    setBodyText(initial.bodyText)
    setIsActive(initial.isActive)
  }

  function handleSave() {
    startTransition(async () => {
      const result = await callAction(() => updateEmailTemplate(template.slug, {
        subject,
        bodyHtml,
        bodyText: bodyText.length > 0 ? bodyText : null,
        isActive,
      }))
      if (result.ok) {
        toast.success("Testo aggiornato", {
          description: onlyOneChanged ?? undefined,
          duration: onlyOneChanged ? 10_000 : undefined,
        })
        router.refresh()
      } else {
        toast.error(result.error)
      }
    })
  }

  return (
    <div className="flex flex-col gap-6 pb-24">
      <header className="flex flex-col gap-3 border-b pb-6">
        <Button asChild variant="ghost" size="sm" className="w-fit -ml-2">
          <Link href="/admin/email-templates">
            <ArrowLeft className="h-4 w-4" />
            Tutti i testi
          </Link>
        </Button>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">
            {template.name}
          </h1>
          <Badge variant="outline" className={CATEGORY_CLASS[template.category]}>
            {CATEGORY_LABEL[template.category]}
          </Badge>
          <code className="rounded bg-muted px-2 py-0.5 font-mono text-xs text-muted-foreground">
            {template.slug}
          </code>
        </div>
        {template.description ? (
          <p className="text-sm text-muted-foreground">{template.description}</p>
        ) : null}
      </header>

      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_230px] lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between rounded-md border p-3">
            <div className="flex flex-col">
              <Label htmlFor="is-active" className="text-sm font-medium">
                Testo in uso
              </Label>
              <span className="text-xs text-muted-foreground">
                Se lo spegni non compare fra i testi da mandare.
              </span>
            </div>
            <Switch
              id="is-active"
              checked={isActive}
              onCheckedChange={setIsActive}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="subject">Oggetto</Label>
            <Input
              id="subject"
              ref={subjectRef}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              onFocus={() => setActiveField("subject")}
              maxLength={200}
              placeholder="Oggetto email"
            />
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Fa parte dell&apos;email: su WhatsApp non c&apos;è.</span>
              <span>{subject.length}/200</span>
            </div>
          </div>

          <Tabs defaultValue="html" className="w-full">
            <TabsList>
              <TabsTrigger value="html">Email</TabsTrigger>
              <TabsTrigger value="text">WhatsApp</TabsTrigger>
            </TabsList>
            <TabsContent value="html" className="mt-3 space-y-2">
              <Textarea
                ref={htmlRef}
                value={bodyHtml}
                onChange={(e) => setBodyHtml(e.target.value)}
                onFocus={() => setActiveField("html")}
                placeholder="<p>Gentile {genitore_nome}, ...</p>"
                className="min-h-[360px] font-mono text-xs"
              />
              {original ? (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  disabled={
                    subject === original.subject && bodyHtml === original.bodyHtml
                  }
                  onClick={() => {
                    setSubject(original.subject)
                    setBodyHtml(original.bodyHtml)
                  }}
                >
                  <RotateCcw className="h-4 w-4" />
                  Torna al testo originale
                </Button>
              ) : null}
            </TabsContent>
            <TabsContent value="text" className="mt-3 space-y-2">
              {onWhatsapp ? null : (
                <p className="text-sm text-muted-foreground">
                  Questo testo oggi parte solo per email: qui c&apos;è la
                  versione senza grafica, per chi legge la posta in solo testo.
                </p>
              )}
              <Textarea
                ref={textRef}
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
                onFocus={() => setActiveField("text")}
                placeholder="Se lo lasci vuoto si usa il testo dell'email, senza grafica."
                className="min-h-[360px] font-mono text-xs"
              />
              {original ? (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  disabled={bodyText === (original.bodyText ?? "")}
                  onClick={() => setBodyText(original.bodyText ?? "")}
                >
                  <RotateCcw className="h-4 w-4" />
                  Torna al testo originale
                </Button>
              ) : null}
            </TabsContent>
          </Tabs>

          <div aria-live="polite" className="space-y-2 empty:hidden">
            {problem ? (
              <p className="rounded-md border border-status-block-border bg-status-block-bg p-3 text-sm text-status-block">
                {problem}
              </p>
            ) : null}
            {onlyOneChanged ? (
              <p className="rounded-md border border-status-fix-border bg-status-fix-bg p-3 text-sm text-status-fix">
                {onlyOneChanged}
              </p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label>Anteprima con dati di esempio</Label>
            <div className="space-y-3 rounded-md border p-4">
              <div className="text-sm">
                <span className="text-muted-foreground">Oggetto: </span>
                <span className="font-medium">{preview.subject}</span>
              </div>
              <EmailHtmlPreview
                title="Anteprima del corpo dell'email"
                html={preview.bodyHtml}
                className="block h-96 w-full rounded border bg-white"
              />
              {preview.bodyText ? (
                <div>
                  <div className="mb-1 text-xs font-medium text-muted-foreground">
                    WhatsApp
                  </div>
                  <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded border bg-muted/30 p-3 font-mono text-xs">
                    {preview.bodyText}
                  </pre>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        <aside className="space-y-4 md:sticky md:top-20 md:max-h-[calc(100dvh-11rem)] md:self-start md:overflow-y-auto">
          <div className="rounded-md border p-3">
            <div className="mb-1 text-sm font-medium">Variabili di questo testo</div>
            <p className="text-xs text-muted-foreground">
              Toccane una per inserirla nel campo in uso ({activeFieldLabel(activeField)}).
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            {variables.map((v) => (
              <Button
                key={v.key}
                type="button"
                variant="outline"
                className="h-auto min-h-11 justify-start px-2 py-1.5 text-left whitespace-normal"
                onClick={() => insertVariable(v.key)}
              >
                <span className="flex flex-col items-start gap-0.5">
                  <code className="font-mono text-xs">{`{${v.key}}`}</code>
                  <span className="text-xs text-muted-foreground">
                    {v.description}
                  </span>
                </span>
              </Button>
            ))}
          </div>
        </aside>
      </div>

      <StickySaveBar
        visible={isDirty}
        submitting={isPending}
        onSave={handleSave}
        onDiscard={handleDiscard}
      />
      <UnsavedChangesGuard dirty={isDirty} />
    </div>
  )
}

function activeFieldLabel(field: ActiveField): string {
  if (field === "subject") return "Oggetto"
  if (field === "html") return "Email"
  return "WhatsApp"
}
