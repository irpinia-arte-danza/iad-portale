import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

// «Apri WhatsApp» è un link solo quando numero e testo sono pronti; prima è
// un tasto spento, che non apre niente e non lascia tracce.

vi.mock("@/components/ui/dialog", () => {
  const Pass = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>
  return {
    Dialog: Pass,
    DialogContent: Pass,
    DialogDescription: Pass,
    DialogFooter: Pass,
    DialogHeader: Pass,
    DialogTitle: Pass,
  }
})

const { TwoChannelReminderDialog } = await import("./two-channel-dialog")

function render(over: {
  phone?: string | null
  text?: string
  loading?: boolean
  noPreview?: boolean
  error?: string
}) {
  return renderToStaticMarkup(
    <TwoChannelReminderDialog
      open
      onOpenChange={() => {}}
      title="Sollecita"
      description=""
      isBulk={false}
      channel="WHATSAPP"
      onChannelChange={() => {}}
      preview={
        over.noPreview
          ? null
          : {
              recipientName: "Anna Prova",
              recipientEmail: null,
              recipientPhone: over.phone === undefined ? "392 1234567" : over.phone,
              athleteName: "Lia Prova",
              subject: "S",
              bodyHtml: "",
            }
      }
      previewError={over.error ?? null}
      isLoadingPreview={over.loading ?? false}
      whatsappText={over.text ?? "Ciao"}
      onWhatsappTextChange={() => {}}
      onWhatsappOpened={() => {}}
      onSendEmail={() => {}}
      isSending={false}
      canSendEmail={false}
      sendLabel="Invia"
    />,
  )
}

const LINK = /<a [^>]*href="https:\/\/wa\.me\/[^"]*"/
const OFF = /<button[^>]*disabled=""[^>]*>(<svg.*?<\/svg>)?Apri WhatsApp<\/button>/

describe("Apri WhatsApp", () => {
  it("pronto: link al numero giusto", () => {
    expect(render({})).toContain("https://wa.me/393921234567?text=Ciao")
  })

  it.each([
    ["anteprima non arrivata", { noPreview: true }],
    ["anteprima in caricamento", { loading: true }],
    ["senza numero", { phone: null }],
    ["senza testo", { text: "  " }],
    ["rata già incassata", { noPreview: true, error: "Rata già incassata" }],
  ])("%s: spento", (_, over) => {
    const html = render(over)
    expect(html).not.toMatch(LINK)
    expect(html).toMatch(OFF)
  })

  it("il motivo del blocco si legge anche dal canale WhatsApp", () => {
    expect(render({ noPreview: true, error: "Rata già incassata" })).toContain(
      'role="alert"',
    )
  })
})
