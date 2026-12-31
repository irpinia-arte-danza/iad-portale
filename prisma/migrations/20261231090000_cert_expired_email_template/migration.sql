-- Testo "certificato scaduto": la richiesta alla famiglia quando il certificato
-- medico è già scaduto. Quello esistente (cert-reminder) parla di una scadenza
-- futura: per un certificato scaduto da 19 giorni scriveva «scade il …
-- (-19 giorni)» e chiedeva di rinnovarlo «prima della scadenza».
--
-- Additiva e idempotente: ON CONFLICT DO NOTHING. I testi già salvati non si
-- toccano. Nessuna modifica allo schema.

INSERT INTO email_templates (
  id, slug, name, description, subject, body_html, body_text,
  category, is_active, created_at, updated_at
)
VALUES (
  'cl1c0certscaduto000000001',
  'certificato-scaduto',
  'Certificato medico scaduto',
  'Richiesta alla famiglia quando il certificato medico dell''allieva è già scaduto',
  'Certificato medico di {allieva_nome} scaduto il {data_scadenza}',
  '<p>Gentile {genitore_nome},</p>
<p>il certificato medico di <strong>{allieva_nome}</strong> è scaduto il <strong>{data_scadenza}</strong>, da {giorni_scaduto}.</p>
<p>Finché non ne abbiamo uno valido non può fare lezione: può portarlo in sala o inviarcelo a <a href="mailto:info@irpiniaartedanza.it">info@irpiniaartedanza.it</a>.</p>
<p>Grazie,<br>IAD Irpinia Arte Danza</p>',
  'Gentile {genitore_nome}, il certificato medico di {allieva_nome} è scaduto il {data_scadenza}, da {giorni_scaduto}. Finché non ne abbiamo uno valido non può fare lezione: può portarlo in sala o inviarcelo a info@irpiniaartedanza.it. Grazie, IAD Irpinia Arte Danza',
  'PROMEMORIA',
  true,
  NOW(),
  NOW()
)
ON CONFLICT (slug) DO NOTHING;
