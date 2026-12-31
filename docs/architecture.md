# Architecture Decision Records (ADR) — IAD Portale

> Questo documento traccia le **decisioni architetturali** prese nel progetto, con il contesto e le motivazioni.

---

## ADR-001: Dominio di produzione `area.irpiniaartedanza.it`

**Data**: 2026-04-19
**Status**: ✅ Accettata

### Decisione
`area.irpiniaartedanza.it` come sottodominio dedicato.

### Motivazione
- "area" = parola universalmente compresa dai genitori italiani
- Separa sito vetrina (futuro) dal gestionale
- Caldo e non-tech

---

## ADR-002: Stack Next.js 15 + Supabase + Prisma + **shadcn/ui**

**Data**: 2026-04-19
**Status**: ✅ Accettata (aggiornato da HeroUI a shadcn/ui)

### Decisione
- **Next.js 15** App Router + Server Components + React 19
- **Supabase** (Postgres + Auth + Storage) Ireland eu-west-1
- **Prisma** come ORM
- **shadcn/ui + Tailwind + Radix** come UI library
- **Lucide React** per icone
- **Geist Sans + Geist Mono** come font
- **Vercel** hosting
- **Resend** provider email

### Motivazione shadcn/ui (vs HeroUI iniziale)
- Controllo totale: codice nel repo, nessun black-box
- Stile "dashboard-grade" perfetto per gestionali
- TanStack Table integrato per DataTable potenti
- Più flessibilità per custom component
- Standard de facto per admin panel nel 2026

### Font Geist
- Moderno, leggibile, pensato per UI digitali (di Vercel)
- Geist Mono specifico per numeri monetari in tabelle

---

## ADR-003: Database — un solo progetto Supabase, schema sviluppato in locale

**Data**: 2026-04-19 · **Aggiornata**: 2026-12-29
**Status**: ✅ Accettata (rivista)

### Decisione originale (aprile 2026)
Un solo progetto Supabase `iad-portale`, condiviso tra dev e produzione. No branching, no Docker locale.

### Decisione attuale
Il progetto Supabase resta uno solo ed è la **produzione**, con i dati veri. Le modifiche allo schema si provano su un Postgres locale:
- `npm run db:migrate` e `npm run db:seed` passano da `scripts/guard-local-db.mjs`, che si ferma se `DATABASE_URL` o `DIRECT_URL` non puntano a `localhost` o `127.0.0.1`;
- `db:push` e `db:reset` non esistono più: leggevano `.env.local`, quindi un comando sbagliato cancellava o cambiava lo schema di produzione;
- `npm run db:deploy` (`prisma migrate deploy`) è l'unica via verso la produzione, e applica solo migration già riviste e nel repo.

### Motivazione della scelta originale
- 1 solo sviluppatore → nessun conflitto
- Zero setup locale
- Traffico bassissimo in sviluppo

---

## ADR-004: Auth tramite Supabase Auth, link di accesso inviati con Resend

**Data**: 2026-04-19 · **Aggiornata**: 2026-09-14 (sprint onboarding)
**Status**: ✅ Accettata (rivista)

### Decisione originale (aprile 2026)
Supabase Auth con Resend come SMTP custom (bypass limite 2 email/ora nativo).

### Decisione attuale
- **Supabase Auth** resta il sistema di autenticazione (sessioni, password, verifica dei link).
- **Inviti e recupero password di genitori e insegnanti non passano più dall'SMTP di Supabase**: il token si genera con `auth.admin.generateLink` (nessuna email inviata da Supabase, nessun rate limit Supabase) e l'email parte da Resend con i template `accesso-portale` e `recupero-password`, tracciata in `EmailLog`. Il link punta a `/auth/confirm` e poi a `/imposta-password`.
- **Inviti espliciti**: creare un genitore o un insegnante non manda email; l'accesso si invia e reinvia dall'admin. Stato accesso a 4 valori ricavato da `auth.users` + `EmailLog`.
- **Nessuna creazione di utenti** fuori dall'invito admin: Google sign-in rimosso, `/auth/callback` e `/auth/confirm` non creano utenti.
- Da dicembre 2026 anche l'invito admin da Impostazioni passa da qui: l'SMTP configurato in Supabase non manda più niente.
- Durata dei link: "Email OTP Expiration" di Supabase a 86400 secondi (vedi `docs/gotchas.md` §17.35).

### Motivazione della revisione
- Il limite SMTP di Supabase (circa 30 email/ora) rendeva inaffidabile l'invio a ~40 famiglie in una sera, senza un modo di ripetere gli inviti falliti.
- Con Resend i template sono modificabili da `/admin/email-templates`, lo storico è leggibile e i rimbalzi sono visibili.
- Nessuna dipendenza dai template della dashboard Supabase.

Dettagli: `docs/email-system.md` (sezione "Email con link personale") e `CLAUDE.md` (sezione "Accesso all'area riservata").

---

## ADR-005: Iscrizioni — cartaceo e online convivono

**Data**: 2026-04-19
**Status**: ✅ Accettata

Doppio canale, stesso DB. Non forziamo comportamenti.

---

## ADR-006: Importi monetari in centesimi (Int), non Decimal

**Data**: 2026-04-19
**Status**: ✅ Accettata

Niente floating point. Mai.

---

## ADR-007: Soft delete su entità sensibili

**Data**: 2026-04-19
**Status**: ✅ Accettata

`deletedAt` su User, Athlete, Parent, Teacher, Expense, Document. Mai su Payment (solo REVERSED con audit).

---

## ADR-008: Repo strategy — 1 repo singolo per il gestionale

**Data**: 2026-04-19
**Status**: ✅ Accettata

`irpinia-arte-danza/iad-portale`. Niente monorepo. Sito vetrina sarà repo separato.

---

## ADR-009: Logo caricabile dall'admin, mai inline ⭐ NUOVO

**Data**: 2026-04-19
**Status**: ✅ Accettata

### Contesto
Il logo IAD non è stabile: potrebbe essere aggiornato, avere varianti dark/light, cambiare nel tempo. Non ha senso committarlo come asset statico.

### Decisione
Tabella `BrandSettings` (singleton) con:
- `logoUrl` (principale)
- `logoDarkUrl` (variante dark mode, opzionale)
- `faviconUrl`
- Colori primario/secondario
- Dati ASD (nome, indirizzo, CF, IBAN, ecc.)

File caricati in Supabase Storage bucket `brand/`.

Il frontend e i PDF leggono **sempre** dal DB. Fallback a `public/placeholder-logo.svg` se mai caricato.

### Motivazione
- Admin autonomo (nessun deploy per cambiare logo)
- Versioning automatico (ogni upload è un file nuovo)
- Separazione clean tra "brand" e "codice"

---

## ADR-010: Tema dark + light con toggle utente ⭐ NUOVO

**Data**: 2026-04-19
**Status**: ✅ Accettata

### Decisione
- Entrambi i temi disponibili
- All'avvio: rispetta `prefers-color-scheme` OS
- Toggle utente persiste in `User.themePreference`
- Cookie server-side per SSR consistency (evitare flash)
- CSS variables via shadcn pattern

### Motivazione
- Standard moderno, atteso dagli utenti
- Giuseppina lavora spesso di sera → dark comodo
- Genitori su mobile con OS theme → consistency

---

## ADR-011: Doppia chiave temporale (AcademicYear + FiscalYear) ⭐ NUOVO

**Data**: 2026-04-19
**Status**: ✅ Accettata

### Contesto
Le ASD hanno due cicli temporali paralleli:
- **Anno accademico**: settembre → giugno/agosto (iscrizioni, corsi, saggio)
- **Anno fiscale**: 1 gennaio → 31 dicembre (contabilità, bilancio)

Molti gestionali sbagliano modellando solo uno dei due.

### Decisione
Due tabelle separate: `AcademicYear` e `FiscalYear`.

Ogni entità finanziaria (`Payment`, `Expense`, `TeacherCompensation`) referenzia **entrambe** le chiavi.

Le viste applicative filtrano per l'una o l'altra in base al contesto:
- Dashboard iscrizioni → anno accademico
- Cashflow/Report commercialista → anno fiscale

### Motivazione
- Consente report corretti per entrambi i cicli
- Evita scempi tipo "contabilità fiscale a cavallo dell'estate"

---

## ADR-012: Ricevute con numerazione categorizzata ⭐ NUOVO

**Data**: 2026-04-19
**Status**: ✅ Accettata

### Decisione
Enum `ReceiptCategory` con numerazione separata per categoria:

| Categoria | Esempio |
|---|---|
| REGULAR | `IAD/2025-26/196` |
| SHOWCASE | `IAD/2025-26/45/S` |
| COSTUME | `IAD/2025-26/4/C` |
| COMPENSATION | `IAD/2025-26/4` |
| BLANK | `IAD/2025-26/B-1` |

### Motivazione
- Rispecchia prassi contabile già in uso da Giuseppina
- Permette report distinti per tipologia
- Separa contabilmente compensi (prestazione occasionale) da ricevute sportive

### Aggiornamento 2026-09-16 (sprint ricevuta lato admin)
Come implementato oggi, per le ricevute dei pagamenti:
- **Contatore unico** in Impostazioni → Ricevute condiviso da tutte le categorie; la categoria cambia solo il suffisso (`/S` saggio, `/C` costume). Formato `{prefisso}{AA compatto}/{progressivo a 3 cifre}{suffisso}`, es. `IAD/2026-27/007`.
- **Il numero nasce solo con "Emetti ricevuta"** dell'admin, in una transazione che blocca il contatore (nessun doppione, nessun buco). Mai in automatico, mai da un'azione del genitore.
- **Dati congelati sulla ricevuta** all'emissione (pagante, allieva, codici fiscali, causale, importo): la ristampa è identica a numero e data invariati.
- **Una ricevuta non si cancella**: allo storno del pagamento diventa ANNULLATA mantenendo il numero; un pagamento con ricevuta non si può eliminare.
- Registro in `/admin/receipts`, ordinato per numero dentro l'anno di emissione. Compensi e ricevute in bianco non sono ancora implementati.

---

## ADR-013: Solleciti con 3 livelli di controllo ⭐ NUOVO

**Data**: 2026-04-19
**Status**: ✅ Accettata

### Contesto
Automazione solleciti = utilissima, ma rigidità totale = rottura. Famiglie particolari, accordi a voce, preferenze personali esistono.

### Decisione
Tre livelli:

1. **Config globale** (tabella `ReminderConfig` singleton):
   - Abilitato/disabilitato
   - Giorni dopo scadenza per 1° e 2° sollecito
   - Giorni per sospensione

2. **Override per genitore** (`Parent.remindersEnabled`):
   - Se `false`, nessun sollecito automatico a quel genitore
   - Genitore può gestirlo da sé dalle proprie impostazioni

3. **Tasto manuale** "Invia sollecito ora":
   - Nel profilo genitore/alunna
   - Bypassa tutta la logica automatica
   - Tipo email `PAYMENT_REMINDER_MANUAL`
   - Log con `triggeredBy` = user id

### Motivazione
- Giuseppina mantiene controllo sulle singole situazioni
- Automatismo non è "sparo e spero"
- Sistema flessibile come la vita reale

---

## ADR-014: Ruolo Insegnante attivo dall'MVP ⭐ NUOVO

**Data**: 2026-04-19
**Status**: ✅ Accettata

### Contesto
Inizialmente previsto come "predisposto ma inattivo". Poi chiarito che c'è un'aiutante che potrebbe usare il sistema.

### Decisione
Ruolo `TEACHER` attivo dall'MVP con interfaccia minimale:
- Login dedicato
- Vede solo calendario e presenze del proprio corso
- Niente accesso a pagamenti, contabilità, altri corsi
- Permessi nel codice: `requireTeacher()` e filtro sui corsi assegnati (RLS spenta di proposito, `docs/gotchas.md` §17.46)

L'admin decide quando attivare gli account insegnanti.

### Motivazione
- Featurizzare dopo sarebbe più costoso
- Permette scalabilità naturale (1 insegnante oggi, N domani)
- Permessi e UI vanno pensati da subito correttamente

---

## ADR-015: Endas/CSEN via PDF (no API) ⭐ NUOVO

**Data**: 2026-04-19
**Status**: ✅ Accettata

### Contesto
Verificato: Endas e CSEN non hanno API pubbliche. Il tesseramento si fa tramite portale web + l'admin IAD manda al referente la lista.

### Decisione
- Tabella `Affiliation` per tracciare affiliazioni per atleta + ente + anno
- Stati: PENDING → SENT → CONFIRMED → EXPIRED
- **Export PDF** tabellare dedicato per referente Endas
- **Export PDF** tabellare dedicato per referente CSEN
- Numero tessera salvato quando ricevuto dal referente

### Motivazione
Pragmatismo: niente integrazioni fantasma, ma sistema strutturato.

---

## ADR-016: Entrate e Uscite separate + Cashflow unificato ⭐ NUOVO

**Data**: 2026-04-19
**Status**: ✅ Accettata

### Decisione
- `Payment` = entrate (quote, stage, saggio, costumi)
- `Expense` = uscite (affitto, F24, compensi, utenze, ecc.)
- Vista `CashflowEntry` (query/view applicativa, non tabella) unisce le due
- `TeacherCompensation` = entità dedicata per compensi sportivi, con link a `Expense`

### Motivazione
- Separazione semantica chiara
- Riutilizzo di enum specifici per categoria
- Join logici per il cashflow unificato senza duplicazione

---

## ADR-017: SumUp Payment Links in V2 (non MVP)

**Data**: 2026-04-19
**Status**: ✅ Accettata

### Decisione
Nell'MVP i pagamenti sono **offline-only** (admin registra contanti/bonifico/POS). SumUp API da verificare e integrare in V2.

### Motivazione
- Integrazione SumUp richiede verifica contratto + credenziali developer
- Non è bloccante per il rilascio del gestionale
- Feature aggiungibile in un'integrazione separata senza impatto su resto del codice

---

_Ultimo aggiornamento: 2026-09-16 — ADR-004 rivista (sprint onboarding: inviti via generateLink + Resend), ADR-012 aggiornata (sprint ricevuta lato admin)._
