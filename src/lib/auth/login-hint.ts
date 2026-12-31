import { escapeHtml } from "@/lib/resend/template-vars"

import type { EmailBody } from "./privacy-footer"

// ─────────────────────────────────────────────────────────────────────────
// L'invito dice anche da dove si entra la volta dopo.
//
// Il link dell'email vale una volta sola: chi lo riapre il mese dopo per
// guardare i contributi deve sapere che c'è un indirizzo, e con cosa si
// entra. Come per il link all'informativa (privacy-footer.ts) la frase si
// aggiunge dopo il rendering, così c'è anche con un modello modificato da
// /admin/email-templates; sta subito dopo il tasto, e non si raddoppia se il
// modello la contiene già.
// ─────────────────────────────────────────────────────────────────────────

export const LOGIN_HINT_KEY = "con la tua email e la password che scegli"

export function withLoginHint(body: EmailBody, link: string, appUrl: string): EmailBody {
  const url = escapeHtml(appUrl)
  return {
    html: body.html.includes(LOGIN_HINT_KEY)
      ? body.html
      : insertAfter(
          body.html,
          escapeHtml(link),
          "</p>",
          `<p>Dopo la prima volta, entra da <a href="${url}">${url}</a> ${LOGIN_HINT_KEY}.</p>`,
        ),
    text: body.text.includes(LOGIN_HINT_KEY)
      ? body.text
      : insertAfter(body.text, link, "\n", `Dopo la prima volta, entra da ${appUrl} ${LOGIN_HINT_KEY}.`),
  }
}

// Dopo la fine del paragrafo (o della riga) che contiene l'ultimo link;
// altrimenti in fondo
function insertAfter(content: string, link: string, end: string, sentence: string): string {
  const at = content.lastIndexOf(link)
  const close = at === -1 ? -1 : content.indexOf(end, at)
  if (close === -1) return `${content}\n${sentence}`
  const cut = close + end.length
  return end === "\n"
    ? `${content.slice(0, cut)}${sentence}\n${content.slice(cut)}`
    : `${content.slice(0, cut)}\n${sentence}${content.slice(cut)}`
}
