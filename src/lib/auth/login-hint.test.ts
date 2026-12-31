import { describe, expect, it } from "vitest"

import { withLoginHint } from "./login-hint"

const APP = "https://area.test"
const LINK = `${APP}/auth/confirm?token_hash=abc&type=invite`
const HTML_LINK = LINK.replace("&", "&amp;")
const PHRASE = "con la tua email e la password che scegli"

describe("withLoginHint", () => {
  it("dice da dove si entra dopo, subito sotto il tasto", () => {
    const out = withLoginHint(
      {
        html: `<p>Ciao</p>\n<p><a href="${HTML_LINK}">Attiva</a></p>\n<p>Fine</p>`,
        text: `Ciao\n${LINK}\nFine`,
      },
      LINK,
      APP,
    )
    expect(out.html).toBe(
      `<p>Ciao</p>\n<p><a href="${HTML_LINK}">Attiva</a></p>\n<p>Dopo la prima volta, entra da <a href="${APP}">${APP}</a> ${PHRASE}.</p>\n<p>Fine</p>`,
    )
    expect(out.text).toBe(`Ciao\n${LINK}\nDopo la prima volta, entra da ${APP} ${PHRASE}.\nFine`)
  })

  it("link in fondo, senza paragrafo: la frase va in fondo", () => {
    const out = withLoginHint({ html: HTML_LINK, text: LINK }, LINK, APP)
    expect(out.html.endsWith(`${PHRASE}.</p>`)).toBe(true)
    expect(out.text).toBe(`${LINK}\nDopo la prima volta, entra da ${APP} ${PHRASE}.`)
  })

  it("non si raddoppia se il modello la contiene già", () => {
    const body = { html: `<p>Entra ${PHRASE}</p>`, text: `Entra ${PHRASE}` }
    expect(withLoginHint(body, LINK, APP)).toEqual(body)
  })
})
