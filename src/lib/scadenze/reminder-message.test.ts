import { describe, expect, it } from "vitest"

import { composeReminder as compose, type ReminderRate } from "./reminder-message"

// Lo spazio prima di € è insecabile: qui si scrive normale
const composeReminder = (...args: Parameters<typeof compose>) => {
  const m = compose(...args)
  const plain = (text: string) => text.replace(/\u00a0/g, " ")
  return {
    ...m,
    bodyHtml: plain(m.bodyHtml),
    bodyText: m.bodyText && plain(m.bodyText),
    whatsappText: plain(m.whatsappText),
  }
}

// I testi salvati oggi in produzione (prisma/seed.ts)
const SOLLECITO = {
  subject: "Promemoria: contributo di {mese} - {allieva_nome}",
  bodyHtml: `<p>Gentile {genitore_nome},</p>
<p>le ricordiamo che il contributo di <strong>{mese}</strong> per {allieva_nome} risulta ancora da saldare.</p>
<ul>
  <li><strong>Importo</strong>: {importo}</li>
  <li><strong>Scadenza</strong>: {data_scadenza}</li>
</ul>
<hr>
<p><small>A.S.D. Prova</small></p>`,
  bodyText: `Gentile {genitore_nome},
il contributo di {mese} per {allieva_nome} è da saldare.
Importo: {importo}
Scadenza: {data_scadenza}
A.S.D. Prova`,
}

function rate(id: string, athleteName: string, month: number, over: Partial<ReminderRate> = {}): ReminderRate {
  const periodo = { 9: "settembre 2026", 10: "ottobre 2026", 11: "novembre 2026" }[month]!
  return {
    scheduleId: id,
    athleteId: athleteName,
    athleteName,
    periodo,
    amountCents: 5000,
    dueDate: new Date(Date.UTC(2026, month - 1, 10)),
    courseName: "Classica",
    feeTypeLabel: "Contributo mensile",
    ...over,
  }
}

const FOUR = [
  rate("1", "Noemi Prova", 10),
  rate("2", "Sara Prova", 10, { amountCents: 3000 }),
  rate("3", "Noemi Prova", 11),
  rate("4", "Sara Prova", 11),
]

describe("una rata", () => {
  it("il testo di sempre, senza elenco", () => {
    const m = composeReminder(SOLLECITO, "Anna Prova", [FOUR[0]])
    expect(m.subject).toBe("Promemoria: contributo di ottobre 2026 - Noemi Prova")
    expect(m.whatsappText).toBe(`Gentile Anna Prova,
il contributo di ottobre 2026 per Noemi Prova è da saldare.
Importo: 50,00 €
Scadenza: 10/10/2026
A.S.D. Prova`)
    expect(m.bodyHtml).not.toContain("•")
  })
})

describe("più rate", () => {
  it("plurale, totale ed elenco per figlia in fondo", () => {
    const m = composeReminder(SOLLECITO, "Anna Prova", FOUR)
    expect(m.whatsappText).toBe(`Gentile Anna Prova,
i contributi di: ottobre 2026 e novembre 2026 per Noemi Prova e Sara Prova sono da saldare.
Totale: 180,00 €
Prima scadenza: 10/10/2026
A.S.D. Prova

Noemi Prova
• ottobre 2026: 50,00 €
• novembre 2026: 50,00 €
Sara Prova
• ottobre 2026: 30,00 €
• novembre 2026: 50,00 €`)
    expect(m.subject).toContain("contributi di ottobre 2026 e novembre 2026")
    expect(m.bodyHtml).toContain(
      "i contributi di: <strong>ottobre 2026 e novembre 2026</strong> per Noemi Prova e Sara Prova risultano ancora",
    )
    expect(m.bodyHtml).toContain("<strong>Totale</strong>: 180,00 €")
    // Prima della firma
    expect(m.bodyHtml.indexOf("Sara Prova<br>•")).toBeLessThan(m.bodyHtml.indexOf("<hr>"))
  })

  it("tolta una spunta: totale ed elenco cambiano", () => {
    const m = composeReminder(SOLLECITO, "Anna Prova", FOUR.slice(0, 3))
    expect(m.totalCents).toBe(13000)
    expect(m.whatsappText).toContain("Totale: 130,00 €")
    expect(m.whatsappText.match(/•/g)).toHaveLength(3)
  })

  it("il modello con {elenco_rate}: l'elenco sta lì e una volta sola", () => {
    const m = composeReminder(
      { subject: "S", bodyHtml: "<p>{elenco_rate}</p><p>Grazie</p>", bodyText: "Ecco:\n{elenco_rate}\nGrazie" },
      "Anna",
      FOUR,
    )
    expect(m.bodyHtml).toMatch(/^<p>Noemi Prova<br>• .*<\/p><p>Grazie<\/p>$/)
    expect(m.whatsappText).toMatch(/^Ecco:\nNoemi Prova\n[^]*€\nGrazie$/)
    expect(m.whatsappText.match(/•/g)).toHaveLength(4)
  })

  it("un modello che non dice l'importo: il totale va con l'elenco", () => {
    const m = composeReminder({ subject: "S", bodyHtml: "<p>Ciao</p>", bodyText: null }, "Anna", FOUR)
    expect(m.whatsappText).toMatch(/^Ciao\n[^]*Totale: 180,00 €$/)
  })

  it("una frase riscritta resta com'è", () => {
    const m = composeReminder(
      { subject: "S", bodyHtml: "", bodyText: "Mancano {importo}. Il contributo si paga entro il 10." },
      "Anna",
      FOUR,
    )
    expect(m.bodyText).toContain("Mancano 180,00 €. Il contributo si paga entro il 10.")
  })

  it("due corsi nello stesso mese: si nomina il corso", () => {
    const m = composeReminder(SOLLECITO, "Anna", [
      rate("1", "Noemi Prova", 10),
      rate("2", "Noemi Prova", 10, { courseName: "Moderna" }),
    ])
    expect(m.whatsappText).toContain("• ottobre 2026, Moderna: 50,00 €")
  })

  it("un nome non diventa HTML", () => {
    const m = composeReminder(SOLLECITO, "Anna", [
      rate("1", "Noemi <b>", 10),
      rate("2", "Noemi <b>", 11),
    ])
    expect(m.bodyHtml).not.toContain("Noemi <b>")
    expect(m.bodyHtml).toContain("Noemi &lt;b&gt;<br>•")
  })
})
