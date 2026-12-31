// ─────────────────────────────────────────────────────────────────────────
// I testi di partenza, come li hanno inseriti le migration (e il seed).
//
// Servono a «Torna al testo originale» e, per l'accesso all'area riservata,
// come riserva se il testo salvato non si può usare. Un test controlla che le
// loro variabili siano quelle del catalogo.
//
// Se una migration cambia un testo salvato, va cambiato anche qui.
// ─────────────────────────────────────────────────────────────────────────

export type TemplateContent = {
  subject: string
  bodyHtml: string
  // null: su WhatsApp va il testo dell'email, senza grafica
  bodyText: string | null
}

export const TEMPLATE_ORIGINALS = {
  "sollecito-scadenza": {
    subject: "Promemoria: contributo di {mese} - {allieva_nome}",
    bodyHtml: `<p>Gentile {genitore_nome},</p>
<p>le ricordiamo che il contributo di <strong>{mese}</strong> per {allieva_nome} risulta ancora da saldare.</p>
<ul>
  <li><strong>Importo</strong>: {importo}</li>
  <li><strong>Scadenza</strong>: {data_scadenza}</li>
</ul>
<p>La preghiamo di regolarizzare quanto prima.</p>
<p>Per informazioni: <a href="mailto:info@irpiniaartedanza.it">info@irpiniaartedanza.it</a></p>
<hr>
<p><small>Email automatica, non rispondere.<br>
A.S.D. IAD Irpinia Arte Danza</small></p>`,
    bodyText: `Gentile {genitore_nome},
il contributo di {mese} per {allieva_nome} è da saldare.
Importo: {importo}
Scadenza: {data_scadenza}
Info: info@irpiniaartedanza.it
A.S.D. IAD Irpinia Arte Danza`,
  },
  "promemoria-scadenza": {
    subject: "Scadenza in arrivo - contributo di {mese}",
    bodyHtml: `<p>Gentile {genitore_nome},</p>
<p>il contributo di {mese} per {allieva_nome} scade il <strong>{data_scadenza}</strong>.</p>
<p>Importo: <strong>{importo}</strong></p>
<p>Grazie per il pagamento puntuale.</p>
<hr>
<p><small>A.S.D. IAD Irpinia Arte Danza</small></p>`,
    bodyText: null,
  },
  "cert-reminder": {
    subject: "Certificato medico {tipo_certificato} di {allieva_nome} — scadenza {data_scadenza}",
    bodyHtml: `<p>Gentile {genitore_nome},</p>
<p>le ricordiamo che il certificato medico <strong>{tipo_certificato}</strong> di <strong>{allieva_nome}</strong> scade il <strong>{data_scadenza}</strong> ({giorni_scadenza} giorni).</p>
<p>Per consentire la prosecuzione delle attività in palestra, le chiediamo di provvedere al rinnovo prima della scadenza.</p>
<p>Una volta effettuata la visita medica, può consegnare il nuovo certificato in segreteria oppure inviarlo via email a <a href="mailto:info@irpiniaartedanza.it">info@irpiniaartedanza.it</a>.</p>
<p>Grazie per la collaborazione.</p>
<hr>
<p><small>A.S.D. IAD Irpinia Arte Danza</small></p>`,
    bodyText: `Gentile {genitore_nome},
il certificato medico {tipo_certificato} di {allieva_nome} scade il {data_scadenza} ({giorni_scadenza} giorni).
Per la prosecuzione delle attività, è necessario il rinnovo prima della scadenza.
Consegna in segreteria o via email a info@irpiniaartedanza.it.
A.S.D. IAD Irpinia Arte Danza`,
  },
  "certificato-scaduto": {
    subject: "Certificato medico di {allieva_nome} scaduto il {data_scadenza}",
    bodyHtml: `<p>Gentile {genitore_nome},</p>
<p>il certificato medico di <strong>{allieva_nome}</strong> è scaduto il <strong>{data_scadenza}</strong>, da {giorni_scaduto}.</p>
<p>Finché non ne abbiamo uno valido non può fare lezione: può portarlo in sala o inviarcelo a <a href="mailto:info@irpiniaartedanza.it">info@irpiniaartedanza.it</a>.</p>
<p>Grazie,<br>IAD Irpinia Arte Danza</p>`,
    bodyText: `Gentile {genitore_nome}, il certificato medico di {allieva_nome} è scaduto il {data_scadenza}, da {giorni_scaduto}. Finché non ne abbiamo uno valido non può fare lezione: può portarlo in sala o inviarcelo a info@irpiniaartedanza.it. Grazie, IAD Irpinia Arte Danza`,
  },
  "certificato-mancante": {
    subject: "Certificato medico di {allieva_nome}",
    bodyHtml: `<p>Gentile {genitore_nome},</p>
<p>per <strong>{allieva_nome}</strong> non abbiamo ancora il certificato medico.</p>
<p>Senza certificato non può fare lezione: può portarlo in sala o inviarcelo.</p>
<p>Grazie,<br>IAD Irpinia Arte Danza</p>`,
    bodyText: `Gentile {genitore_nome}, per {allieva_nome} non abbiamo ancora il certificato medico. Senza certificato non può fare lezione: può portarlo in sala o inviarcelo. Grazie, IAD Irpinia Arte Danza`,
  },
  "stage-invite": {
    subject: "Stage {stage_titolo} — {stage_data} — iscrizioni aperte",
    bodyHtml: `<p>Gentile {genitore_nome},</p>
<p>siamo felici di invitare <strong>{allieva_nome}</strong> allo stage <strong>{stage_titolo}</strong>.</p>
<ul>
  <li><strong>Quando</strong>: {stage_data} dalle {stage_orario_inizio}</li>
  <li><strong>Dove</strong>: {stage_luogo}</li>
  <li><strong>Contributo di partecipazione</strong>: {stage_quota}</li>
  <li><strong>Scadenza iscrizioni</strong>: {stage_scadenza}</li>
</ul>
<p>Per iscrivere {allieva_nome}, accedi all'area genitori: <a href="{stage_link}">{stage_link}</a></p>
<p>Per informazioni: <a href="mailto:info@irpiniaartedanza.it">info@irpiniaartedanza.it</a></p>
<hr>
<p><small>A.S.D. IAD Irpinia Arte Danza</small></p>`,
    bodyText: `Gentile {genitore_nome},
siamo felici di invitare {allieva_nome} allo stage {stage_titolo}.
Quando: {stage_data} dalle {stage_orario_inizio}
Dove: {stage_luogo}
Contributo: {stage_quota}
Scadenza iscrizioni: {stage_scadenza}
Iscrizioni: {stage_link}
Info: info@irpiniaartedanza.it
A.S.D. IAD Irpinia Arte Danza`,
  },
  "ricevuta-emessa": {
    subject: "Ricevuta n. {numero_ricevuta} — {allieva_nome}",
    bodyHtml: `<p>Gentile {genitore_nome},</p>
<p>in allegato la ricevuta <strong>n. {numero_ricevuta}</strong> del {data_ricevuta}, intestata a lei per {allieva_nome}.</p>
<p>Importo: <strong>{importo}</strong></p>
<p>La conservi: potrebbe servirle per la dichiarazione dei redditi.</p>
<p>Per qualsiasi chiarimento ci scriva a <a href="mailto:info@irpiniaartedanza.it">info@irpiniaartedanza.it</a> o ci chiami al 320 82 68 353.</p>
<hr>
<p><small>A.S.D. IAD Irpinia Arte Danza</small></p>`,
    bodyText: `Gentile {genitore_nome},

in allegato la ricevuta n. {numero_ricevuta} del {data_ricevuta}, intestata a lei per {allieva_nome}.

Importo: {importo}

La conservi: potrebbe servirle per la dichiarazione dei redditi.

Per qualsiasi chiarimento ci scriva a info@irpiniaartedanza.it o ci chiami al 320 82 68 353.

A.S.D. IAD Irpinia Arte Danza`,
  },
  "accesso-portale": {
    subject: "Il tuo accesso all'{area_nome} — {asd_nome}",
    bodyHtml: `<p>Gentile {destinatario_nome},</p>
<p>è pronto il tuo accesso all'<strong>{area_nome}</strong> di {asd_nome}, dove potrai {descrizione_area}.</p>
<p>Per attivarlo clicca sul pulsante qui sotto e scegli la tua password:</p>
<p><a href="{link_accesso}" style="display:inline-block;padding:12px 20px;background-color:#171717;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:600">Attiva il mio accesso</a></p>
<p>Il link è personale e resta valido per un tempo limitato. Se non funziona più, apri <a href="{link_recupero}">{link_recupero}</a> e inserisci questo indirizzo email: ne riceverai uno nuovo.</p>
<p>Per informazioni: <a href="mailto:{asd_email}">{asd_email}</a></p>
<hr>
<p><small>{asd_nome}</small></p>`,
    bodyText: `Gentile {destinatario_nome},
è pronto il tuo accesso all'{area_nome} di {asd_nome}, dove potrai {descrizione_area}.
Per attivarlo apri questo link e scegli la tua password:
{link_accesso}
Il link è personale e resta valido per un tempo limitato. Se non funziona più, apri {link_recupero} e inserisci questo indirizzo email: ne riceverai uno nuovo.
Per informazioni: {asd_email}
{asd_nome}`,
  },
  "recupero-password": {
    subject: "Imposta una nuova password — {asd_nome}",
    bodyHtml: `<p>Gentile {destinatario_nome},</p>
<p>abbiamo ricevuto una richiesta per impostare una nuova password per il tuo accesso all'area riservata di {asd_nome}.</p>
<p><a href="{link_accesso}" style="display:inline-block;padding:12px 20px;background-color:#171717;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:600">Scegli una nuova password</a></p>
<p>Il link è personale e resta valido per un tempo limitato. Se è scaduto puoi richiederne un altro da <a href="{link_recupero}">{link_recupero}</a>.</p>
<p>Se non hai fatto tu questa richiesta puoi ignorare questa email: la password attuale resta valida.</p>
<hr>
<p><small>{asd_nome} · <a href="mailto:{asd_email}">{asd_email}</a></small></p>`,
    bodyText: `Gentile {destinatario_nome},
abbiamo ricevuto una richiesta per impostare una nuova password per il tuo accesso all'area riservata di {asd_nome}.
Scegli una nuova password da questo link:
{link_accesso}
Il link è personale e resta valido per un tempo limitato. Se è scaduto puoi richiederne un altro da {link_recupero}.
Se non hai fatto tu questa richiesta puoi ignorare questa email: la password attuale resta valida.
{asd_nome} · {asd_email}`,
  },
  "benvenuto-iscrizione": {
    subject: "Benvenuta in A.S.D. IAD - {allieva_nome}",
    bodyHtml: `<p>Gentile {genitore_nome},</p>
<p>siamo felici di accogliere <strong>{allieva_nome}</strong> nel corso di {corso_nome}.</p>
<p>Per informazioni: info@irpiniaartedanza.it</p>
<hr>
<p><small>A.S.D. IAD Irpinia Arte Danza</small></p>`,
    bodyText: null,
  },
  "conferma-pagamento": {
    subject: "Pagamento ricevuto - {allieva_nome}",
    bodyHtml: `<p>Gentile {genitore_nome},</p>
<p>confermiamo il ricevimento del pagamento per {allieva_nome}:</p>
<ul>
  <li>Importo: <strong>{importo}</strong></li>
  <li>Causale: {tipo_quota}</li>
  <li>Data: {data_pagamento}</li>
  <li>Metodo: {metodo}</li>
</ul>
<p>La ricevuta PDF può essere richiesta a info@irpiniaartedanza.it</p>
<hr>
<p><small>A.S.D. IAD Irpinia Arte Danza</small></p>`,
    bodyText: null,
  },
} satisfies Record<string, TemplateContent>

export function originalTemplate(slug: string): TemplateContent | null {
  return Object.hasOwn(TEMPLATE_ORIGINALS, slug)
    ? TEMPLATE_ORIGINALS[slug as keyof typeof TEMPLATE_ORIGINALS]
    : null
}
