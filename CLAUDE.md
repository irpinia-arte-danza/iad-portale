# CLAUDE.md — Contesto progetto IAD Portale

> Questo file è letto automaticamente da Claude Code a ogni sessione.
> Contiene tutto il contesto stabile del progetto: dominio, stack, convenzioni, vincoli.
> Se una regola cambia, aggiorna **questo file prima** del codice.

---

## 🎯 Missione del progetto

**IAD Portale** è il gestionale web della **A.S.D. IAD Irpinia Arte Danza** (Montella, AV), una scuola di danza con ~64 iscritte (target 100 nel 2026/27).

**Dominio di produzione**: https://area.irpiniaartedanza.it

Il gestionale sostituisce il lavoro manuale della titolare **Giuseppina Ciociola** (oggi scrive ricevute a mano, gestisce contabilità su Drive, e tutto il resto in cartaceo) e fornisce ai **genitori** un'area riservata per consultare pagamenti, presenze dei figli, scadenze e iscriversi a stage/saggio.

**Obiettivo primario**: ridurre il lavoro manuale di Giuseppina (ricevute, contabilità, tesseramenti), automatizzare le comunicazioni coi genitori, tenere la contabilità sotto controllo.

---

## 👥 Utenti del sistema

| Ruolo | Chi | Cosa fa |
|---|---|---|
| **Admin** | Giuseppina (titolare) | Tutto: anagrafiche, presenze, pagamenti, ricevute, contabilità, reportistica, impostazioni |
| **Teacher** | Insegnanti (es. aiutante di Giuseppina) | Interfaccia minimale: vede calendario proprio, segna presenze, consulta anagrafica alunne del suo corso |
| **Parent** | Genitori/tutori | Area riservata self-service (vedi permessi sotto) |
| **Card manager** | Referente tessere ENDAS (socio) | Solo `/tessere`: coda da tesserare con i dati anagrafici che chiede l'ente, elenco da scaricare, caricamento dei PDF delle tessere. Niente contatti, genitori, certificati, pagamenti. Query sue in `src/lib/cards/manager-queries.ts`; guardie `requireCardManager()` e `requireCardUploader()` |

⚠️ **Non c'è ruolo "Atleta"** nell'auth. Le atlete sono **entità anagrafiche**, non utenti che fanno login. Chi fa login è il **genitore** (o l'atleta stessa se maggiorenne).

### Permessi Genitore — cosa PUÒ fare
- Iscriversi agli **stage** e pagare relativa quota
- Iscriversi al **saggio** e pagare quote partecipazione + costumi/accessori
- (V2) Pagare tramite link SumUp
- Ricevere comunicazioni dall'admin (email, broadcast)
- Vedere **calendario lezioni** dei propri figli
- Vedere **presenze/assenze** dei propri figli
- Scaricare la **tessera** delle figlie minorenni (o la propria, se allieva maggiorenne). Del **certificato medico** vedono solo stato e scadenza, mai il file; i moduli dei consensi no
- Vedere **storico pagamenti** e scaricare ricevute PDF
- Vedere **quote in sospeso**
- **Gestire dati anagrafici** propri e dei figli (aggiornare indirizzo, telefono, ecc.)
- Iscrivere i figli ai **corsi** a inizio anno accademico
- Avere **più figli associati** al proprio account

### Permessi Genitore — cosa NON PUÒ fare
- **Giustificare assenze** (non serve: vale la regola "non recuperi, non rimborsi")
- **Comunicare con gli insegnanti** (comunicazione solo unidirezionale da admin)
- Revocare consensi di altri (solo i propri)

### Permessi Insegnante
- Vede **solo** i corsi a cui è assegnata
- Segna **presenze** delle sue alunne
- Consulta anagrafica alunne del proprio corso (no contatti genitori sensibili, no dati finanziari)
- Non accede a: pagamenti, contabilità, impostazioni, altri corsi

---

## 🏛️ Contesto dominio: cos'è una ASD e cosa deve rispettare il gestionale

Una **Associazione Sportiva Dilettantistica (ASD)** è regolata in Italia da normative specifiche. Queste regole **guidano il modello dati** e vanno rispettate sempre.

### Doppia chiave temporale: anno accademico + anno fiscale
È una delle feature architetturali più importanti:

- **Anno accademico** (settembre → giugno/agosto): iscrizioni, corsi, saggio, tesseramenti, quote frequenza, statistiche iscritti
- **Anno fiscale** (1 gennaio → 31 dicembre): contabilità, bilancio, compensi, ricevute, F24, report per il commercialista

Ogni **movimento contabile** (entrata o uscita) viene associato **automaticamente a entrambi** in modo che:
- `Finanze › Movimenti 2026` (fiscale) mostra tutto dall'1/1 al 31/12
- `Dashboard › Anno 2025-2026` (accademico) mostra tutto da settembre 2025 a giugno 2026

### Iscrizione a socio
Non è un "cliente": è un **socio** dell'ASD. L'iscrizione richiede:
1. Compilazione modulo (cartaceo o online)
2. Quota associativa annuale (comprende tesseramento + assicurazione)
3. 5 consensi obbligatori (vedi sotto)
4. Certificato medico di idoneità sportiva non agonistica (in corso di validità)

### 5 consensi obbligatori
Ogni socio deve accettare:
1. **Regolamento ASD** (cambia ogni anno — versionato!)
2. **Condizioni di recesso** (quote non rimborsabili)
3. **Liberatoria foto/video** (revocabile in qualsiasi momento)
4. **Condizioni di pagamento** (entro il 10 del mese)
5. **Trattamento dati personali GDPR**

Ogni consenso è salvato con: `acceptedAt`, `documentVersion`, `ipAddress` (se online).

### Quote
- **Quota associativa annuale**: una tantum, non rimborsabile
- **Quota di frequenza**: mensile o trimestrale, scadenza **giorno configurabile** (default 10)
- **Quota stage**: per singolo stage, pagata all'iscrizione
- **Quota saggio**: in 2 rate (entro gennaio + entro aprile)
- **Costumi/accessori saggio**: pagamento separato, per atleta

### Tesseramenti (Endas / CSEN)
IAD è affiliata a **Endas** e **CSEN**. Entrambi gli enti **non hanno API pubbliche**.

Il flusso operativo è:
1. Ogni nuovo iscritto va tesserato tramite portale dell'ente (Endas RAU, CSEN portale)
2. Giuseppina manda al **referente** dell'ente un **PDF con i dati degli iscritti da tesserare**
3. Il referente carica lui i tesserati sul portale

Il sistema quindi:
- Genera **PDF export iscritti per tesseramento** (sia Endas che CSEN), formato tabellare con dati anagrafici necessari
- Traccia data tesseramento + ente + numero tessera (quando ricevuta indietro)
- Alert su tesseramenti mancanti (blocca accesso lezioni finché non tesserati? configurabile)

### Regole di business critiche (dal regolamento 2025/2026)
- Mancato pagamento → **sospensione accesso + sospensione copertura assicurativa** (alert!)
- Assenze **non recuperate** né rimborsate
- Certificato medico **scaduto** → accesso bloccato
- Quote **non rimborsabili** in nessun caso

### Interpretazione A — cartaceo e online convivono
I moduli cartacei IAD restano validi. Giuseppina li riceve firmati e li digitalizza nel sistema. In parallelo, un form online permette iscrizioni native digitali. **Entrambi atterrano nello stesso database.**

---

## 🗂️ Entità core del modello dati

Vedi `prisma/schema.prisma` per lo schema completo. In sintesi:

**Anagrafica**: `User` (auth) → `Parent`, `Athlete`, `Teacher` (profili)
**Organizzazione**: `AcademicYear`, `FiscalYear`, `Course`, `CourseEnrollment`, `Lesson`, `Attendance`
**Eventi speciali**: `Stage`, `StageEnrollment`, `Showcase`, `ShowcaseParticipation`, `Costume`
**Finanza**:
- `Payment` (entrata: quote, stage, saggio, costumi)
- `Expense` (uscita: affitto, F24, utenze, compensi, altro)
- `CashflowEntry` (vista unificata entrate+uscite)
- `Receipt` (numerazione differenziata: quote / saggio / prestazione)
- `TeacherCompensation` (compensi sportivi con soglia €15.000 monitorata)
**Compliance**: `MedicalCertificate`, `Insurance`, `Consent` (versionato), `LegalDocument`, `Document` (scansioni moduli), `Affiliation` (Endas/CSEN)
**Comunicazione**: `EmailLog`, `ReminderConfig` (config solleciti globale + per-genitore override)
**Impostazioni**: `BrandSettings` (logo caricabile, colori, dati ASD)
**Security**: `AuditLog`

---

## 🛠️ Stack tecnologico

| Layer | Tecnologia | Motivo |
|---|---|---|
| Framework | **Next.js 16** | App Router + Server Components + React 19 (route protection via `src/proxy.ts`, nome Next 16 al posto del vecchio `middleware.ts`) |
| Linguaggio | **TypeScript strict** | Type safety ovunque |
| UI | **shadcn/ui + Tailwind CSS v4 + Radix UI** | Controllo totale, look moderno, codice nel repo. Config brand (colori, font, breakpoint) vive in `src/app/globals.css` via `@theme`, **non più** in `tailwind.config.ts` |
| Icone | **Lucide React** | Set completo, coerente con shadcn |
| Font | **Geist Sans** (UI) + **Geist Mono** (numeri monetari) | Moderno, leggibile, ottimo per tabelle |
| Tema | **Scuro di default**, chiaro a scelta | next-themes senza tema di sistema; scelta in localStorage, cambio dal menu utente (vedi `src/lib/theme/theme-config.ts`) |
| Form | **React Hook Form + Zod** | Validation condivisa client/server |
| Tabelle | **Table** di shadcn, `ResponsiveList` | Sotto `md` ogni riga diventa una scheda (`src/components/lists/`) |
| Toast | **Sonner** | Integrato con shadcn |
| Upload | `<input type="file">` + riduzione delle foto nel browser | Logo, certificati, moduli, tessere (`src/lib/uploads/`) |
| ORM | **Prisma 6.x** (pin — NON 7.x, vedi 17.2) | Schema-first, type-safe, eccellente DX |
| Env loading (Prisma CLI) | **dotenv-cli** (wrap script `db:*`, vedi 17.3) | Prisma CLI legge solo `.env`, non `.env.local` |
| DB | **Supabase Postgres** (Ireland eu-west-1) | Piano Free, GDPR-compliant |
| Auth | **Supabase Auth** (link di accesso via `auth.admin.generateLink`, inviati con Resend) | Sicurezza gestita + email tracciate in `EmailLog`. Nessuna email parte più dall'SMTP di Supabase |
| Storage | **Supabase Storage** | Logo, certificati medici, moduli scansionati, ricevute PDF |
| Email | **Resend** | Transazionali + notifiche |
| PDF | **@react-pdf/renderer** | Ricevute, moduli precompilati, export tesseramento |
| Date | **Date nativo + `Intl.DateTimeFormat("it-IT")`** | `date-fns` NON installata. Installare se servono operations complesse (parsing ISO, timezone conversion non banale) in sprint futuri (es. Sprint 5 calendario presenze) |
| Hosting | **Vercel** (team IAD) | Deploy da GitHub main |
| Errori in produzione | **Log di Vercel** (`logError`, `src/instrumentation.ts`) | Nessun servizio esterno: niente Sentry, niente analytics. I log si guardano a mano |

---

## 🎨 Design system

### Tema
- **Dark mode** e **Light mode** gestiti con CSS variables (pattern shadcn)
- **Scuro per tutti di default** (`defaultTheme="dark"`, `enableSystem=false`): `<html class="dark">` già dal server, niente flash bianco
- Scuro/Chiaro si cambia **solo dal menu utente in alto** (`src/components/auth/user-menu.tsx`, lo stesso di Esci) in admin, referente, genitori e insegnanti; la scelta resta in localStorage (next-themes)
- Pagine di accesso (login, password, secondo fattore, conferma invito) sempre scure
- Meta `color-scheme` e `theme-color` seguono il tema attivo (barra di Safari su iPad)
- Email e PDF delle ricevute restano chiari
- Colori accenti limitati: verdi per entrate/successo, rossi per uscite/errori, ambra per warning, viola per compensi, blu per info

### Tipografia
- **Geist Sans** per tutto il testo
- **Geist Mono** specificamente per:
  - Importi monetari in tabelle (allineamento verticale perfetto)
  - Numeri di ricevuta (es. `IAD/2025-26/001`)
  - Codici fiscali, CAP, IBAN

### Componenti chiave (shadcn)
- `Button`, `Input`, `Label`, `Textarea`, `Select`, `Checkbox`, `Switch`, `RadioGroup`
- `Form` (con React Hook Form + Zod)
- `Table`, con `ResponsiveList` per la variante a schede (`src/components/lists/`)
- `Dialog`, `Sheet`, `AlertDialog`, `Popover`
- `Calendar`, `DatePicker` (locale italiano)
- `Tabs`, `Card`, `Badge`
- `Command` (ricerca globale CMD+K)
- `DropdownMenu`, `NavigationMenu`
- `Avatar`, `Skeleton`
- `Toaster` (Sonner)

### Responsive strategy ⭐

**Mobile-first obbligatorio per le aree /parent e /teacher.**

Il target principale di queste due aree è lo **smartphone** (iPhone Safari + Android Chrome): i genitori controllano pagamenti/presenze dal telefono mentre sono in giro; l'insegnante segna presenze in sala di ballo con tablet o telefono, spesso con una sola mano libera. Un layout pensato desktop-first e "adattato" a mobile è sempre più scomodo rispetto a uno pensato mobile-first.

**L'area /admin resta desktop-first** (tabelle contabili, form lunghi, multi-colonna): Giuseppina lavora dal MacBook. Ma anche /admin deve restare **usabile da mobile** per controlli veloci (chi ha pagato oggi, chi è in lezione adesso).

**Breakpoint strategy** (Tailwind v4 standard):
| Breakpoint | Larghezza | Target | Note |
|---|---|---|---|
| (base) | < 640px | Mobile (iPhone SE → iPhone 15) | Minimum supported: 375px |
| `sm` | ≥ 640px | Mobile orizzontale | Raramente usato come breakpoint chiave |
| `md` | ≥ 768px | Tablet (iPad mini) | Pivot da card stack a tabella |
| `lg` | ≥ 1024px | Laptop | Abilita sidebar admin |
| `xl` | ≥ 1280px | Desktop | Layout multi-colonna completo |

**Regole concrete**:
- **Touch target minimo 44×44px** ovunque (Apple HIG + Material Design standard per mobile a11y)
- **Navigazione area /parent e /teacher**: tab-bar inferiore fissa (4-5 voci max) invece di sidebar, stile app nativa
- **Navigazione area /admin**: sidebar su `lg+`, collapsed drawer (Sheet) su `<lg`
- **Tabella → schede**: tutte le tabelle devono avere una variante card/list su `<md`, dove ogni riga diventa una card verticale con azioni primarie visibili e secondarie in dropdown
- **Dialog → Sheet bottom**: su `<md` i Dialog modali diventano Sheet bottom-drawer (pattern mobile nativo)
- **Form lunghi (≥10 campi)**: multi-step wizard con progress bar, mai scroll infinito. Un campo per step su `<md` se critico (es. dati anagrafici atleta)
- **Tastiera ottimizzata** via attributo `inputMode`:
  - `inputMode="numeric"` per CF, CAP, telefono, importi, codici
  - `inputMode="email"` per email
  - `inputMode="decimal"` per quantità con virgola
  - `inputMode="tel"` per telefoni (apre tastierino)
- **Date picker nativo** su `<md`: `<input type="date">` (iOS/Android picker sistema) invece di calendario shadcn custom, che su mobile piccolo è scomodo
- **Dark mode default ovunque** (vedi «Tema»), comodo anche in sala di ballo con luci basse
- **Pull-to-refresh** su /parent dashboard e /teacher calendario (nice-to-have)

**Testing obbligatorio prima di chiudere una PR**:
- Viewport `375×667` (iPhone SE — minimo supportato)
- Viewport `390×844` (iPhone 15 — mainstream)
- Viewport `768×1024` (iPad — tablet insegnante)
- Viewport `1440×900` (MacBook — desktop Giuseppina)
- Test **reale** su almeno un iPhone + un Android tramite Vercel Preview QR code prima di mergeare su main

### Badge per causali contabili (da mockup Finanze)
- Quote mensili → neutro
- Quote saggio → giallo/ambra
- Compenso Giuseppina → viola
- Affitto → blu
- F24 → arancio
- Stage → verde
- Costumi → rosa

---

## ✅ Convenzioni di codice

### Naming
- **File componenti**: `PascalCase.tsx` (es. `AthleteForm.tsx`)
- **File utility**: `kebab-case.ts` (es. `format-date.ts`)
- **File route App Router**: `page.tsx`, `layout.tsx`, `route.ts` (convenzione Next.js)
- **Nomi DB (Prisma)**: `PascalCase` per modelli, `camelCase` per campi, `snake_case` per mapping su DB con `@map`
- **Nomi tabelle DB**: `snake_case` plurali inglesi (`athletes`, `payments`, `academic_years`)

### Lingua nel codice
- **Codice + commenti + identificatori**: sempre in **inglese** (`Athlete`, non `Atleta`)
- **Stringhe visibili all'utente**: sempre in **italiano** (UI, email, PDF)
- Testi scritti direttamente in italiano nei componenti: nessuna libreria di traduzione

### TypeScript
- **`strict: true`** sempre
- Mai `any`. Usare `unknown` + narrowing.
- Tipi espliciti su funzioni esportate
- Prisma genera i tipi, **usiamo quelli** (niente duplicazione)

### React / Next.js
- **Server Components by default**. Usa `"use client"` solo dove serve (stato, eventi, hooks browser)
- **Server Actions** per mutations (`"use server"`)
- **Route Handlers** (`route.ts`) solo per webhook/cron/download file
- **Route protection**: in Next.js 16 il file è `src/proxy.ts` (sostituisce il vecchio `src/middleware.ts`). Lì vivono auth gates, rewrite, redirect e role-based routing
- Niente `useEffect` per fetch: data fetching sempre server-side

### Database & Prisma
- **Migrations versionate**: ogni modifica → `npm run db:migrate -- --name descrittivo`, **solo su un Postgres locale**: `scripts/guard-local-db.mjs` ferma il comando se `DATABASE_URL` o `DIRECT_URL` non sono su `localhost`/`127.0.0.1` (`.env.local` può puntare alla produzione)
- **Verso la produzione solo `npm run db:deploy`** (`prisma migrate deploy`). `db:seed` passa dalla stessa guardia: in produzione non gira. `db:push` e `db:reset` non esistono più e non vanno rimessi; mai `npx prisma db push`/`migrate reset`/`migrate dev` a mano su un database remoto.
- **Soft delete** su entità sensibili (`deletedAt: DateTime?`) invece di DELETE
- **Audit fields** su tutto: `createdAt`, `updatedAt`
- **Importi** sempre in **centesimi (Int)** — mai Float/Decimal per evitare floating point

### Date & timezone
- **Timezone operativo**: `Europe/Rome`
- Date in DB: sempre UTC (`DateTime` Prisma)
- Date in UI: formattate con `Intl.DateTimeFormat("it-IT")` (vedi helper in `src/lib/utils/format.ts`) — `date-fns` NON installata (vedi stack table sopra)
- Formato display italiano: `dd/MM/yyyy` (date), `HH:mm` (ore)
- Quando serve forzare TZ Europe/Rome in un rendering specifico: `date.toLocaleString("it-IT", { timeZone: "Europe/Rome" })`. Per operazioni complesse (parsing ISO con TZ, add/sub robusto) valutare installazione `date-fns` + `date-fns-tz` in sprint futuri.

### Errori
- Mai `alert()` o `console.log()` per l'utente
- Toast Sonner per feedback (`toast.success()`, `toast.error()`)
- Errori server → `logError` (`src/lib/logging/log-error.ts`): codice e campi, mai i valori. Finiscono nei log di Vercel
- Errori validation → mostrati inline nel form (Zod + React Hook Form). Nei form con sezioni richiudibili: `useFormErrorGuide` + `useSectionWithErrors` (`src/lib/forms/`), e un campo che sparisce si azzera
- Server action dal browser: **sempre dentro `callAction`**, con `useActionPending` al posto di `useTransition` (un test lo controlla, vedi `docs/gotchas.md` §17.53)

---

## 🔐 Sicurezza e privacy (CRITICO: dati di minori!)

### Principi non negoziabili
1. **Dati minori**: trattati con cura estrema. Niente analytics invasivi. Niente export non necessari.
2. **I permessi li applica il server**: un genitore **NON DEVE MAI** vedere dati di altri genitori. Un'insegnante **NON DEVE MAI** vedere dati di corsi non suoi. Ogni query e ogni server action comincia con la guardia del suo ruolo e filtra per ambito (`athleteScopeWhere`, corsi assegnati). La **RLS è spenta di proposito**: il portale usa solo Prisma lato server, che la salterebbe; la Data API di Supabase è chiusa dai `REVOKE` in migration (`docs/gotchas.md` §17.46). Mai un `GRANT` a `anon` o `authenticated`.
3. **Secrets mai nel codice**: tutte le API keys in `.env.local` (dev) e Vercel env vars (prod). Mai committare.
4. **Audit log**: azioni critiche (cancellazioni, modifiche pagamenti, export dati, invio email massive) sono loggate in `AuditLog`.
5. **Export GDPR**: ogni genitore deve poter esportare i propri dati e richiedere cancellazione.
6. **Minimizzazione**: raccogliamo solo ciò che serve. Niente campi "nice to have".
7. **Backup**: admin deve poter esportare **tutto** (CSV/XLSX/JSON) per non essere ostaggio del sistema.

### Cosa NON fare mai
- ❌ `localStorage` per dati sensibili (usare solo per preferenze UI tipo tema)
- ❌ Loggare codici fiscali, indirizzi, telefoni
- ❌ Mandare email con dati sensibili in chiaro (solo link a pagine protette)
- ❌ Generare URL che contengano CF o ID atleta esposti (usare UUID opachi)
- ❌ Upload file senza validazione MIME + size check
- ❌ Query o server action senza la guardia del ruolo in prima riga (due test lo controllano)
- ❌ Mostrare a un'insegnante dati contatto/finanza

### Cosa fare SEMPRE
- ✅ Per ogni dato nuovo nelle aree genitori e insegnanti, un test che chi non c'entra non lo vede
- ✅ Rate limiting sui form pubblici (iscrizione, login)
- ✅ Validazione Zod su ogni input, client E server
- ✅ Sanitizzazione HTML se renderizzi contenuto utente
- ✅ CSP header via `next.config.ts`
- ✅ Storico accessi admin (`admin_logins`, 90 giorni) e avvisi email solo sugli accessi anomali (vedi «Flussi email»)
- ✅ 2FA **obbligatoria** per admin: TOTP di Supabase Auth + 8 codici di recupero del portale; `requireAdmin()`, il proxy e le route dei PDF (`accountForRoute()`) accettano solo sessioni aal2 o entrate con un codice di recupero (vedi `docs/gotchas.md` §17.49)

---

## 📬 Flussi email

Sistema email end-to-end operativo (Sprint 3 chiuso 22 aprile 2026).

- **Provider**: Resend API, dominio `irpiniaartedanza.it` verified (SPF / DKIM / DMARC)
- **Mittente**: `notifiche@irpiniaartedanza.it`, Reply-To `info@irpiniaartedanza.it`
- **Capabilities**: template editor runtime (`/admin/email-templates`), invio manuale bulk (`/admin/scadenze`), auto-reminder via cron (3 milestone con dedup `milestoneKey`; **spento da settembre 2026**, tolto da `vercel.json`: i solleciti si mandano a mano da `/admin/scadenze`), webhook delivery tracking (svix HMAC), audit `EmailLog` completo + storico in detail allieva/genitore

Per dettagli architettura, cronologia 9 fasi, gotcha specifici (§17.25-27), file principali ed env vars: **`docs/email-system.md`**.

**Regola: nessuna email alle famiglie parte da sola** (inviti, solleciti, ricevute li manda l'admin). **Due eccezioni, entrambe avvisi di sicurezza**, con testo fisso nel codice (non nei modelli modificabili) e tracciate in `EmailLog`:
1. «La tua password è stata cambiata» (`src/lib/auth/password-changed-email.ts`), all'interessato subito dopo un cambio password da `/imposta-password` o da Impostazioni › Account; `milestoneKey = PASSWORD_CHANGED`.
2. Gli **avvisi agli admin** (`src/lib/auth/security-notice-email.ts`), a tutti gli admin attivi, solo per: accesso riuscito da un dispositivo nuovo o da fuori Italia, cinque tentativi falliti in dieci minuti su un account admin (una sola email), azzeramento del secondo fattore, collegamento di una nuova app del secondo fattore. Inviati con `after()`, mai bloccanti per il login; `milestoneKey = SECURITY_*`. Storico in `admin_logins` (90 giorni), pagina Impostazioni › Accessi.

### WhatsApp (MVP = link manuale)
Per ora NON integriamo WhatsApp Business API. Però ogni pagina rilevante ha un bottone "Invia via WhatsApp" che apre `wa.me/NUMERO?text=MESSAGGIO_PRECOMPILATO`. Giuseppina clicca → si apre WhatsApp Web → manda.

---

## 🔑 Accesso all'area riservata (genitori e insegnanti)

Sprint onboarding (settembre 2026). Regole stabili:

- **Inviti espliciti**: `createParent` e `createTeacher` **non inviano email**. L'accesso si manda con "Invia accesso" / "Reinvia accesso" (singolo da lista o scheda, multiplo dalla lista genitori). Ogni invio genera un link nuovo e invalida il precedente.
- **Stato accesso a 4 valori**, ricavato senza campi duplicati (`auth.users` + `EmailLog`): Senza email · Mai invitato · Invitato (data) · Attivo (ultimo accesso). Logica in `src/lib/auth/access-status.ts`.
- **Link personali** (invito e recupero) generati con `auth.admin.generateLink` e inviati con Resend, mai con l'SMTP di Supabase. Destinazione `/auth/confirm`. Dettagli e limiti in `docs/email-system.md`.
- **Un account, un ruolo**: anche admin e referente si invitano con lo stesso motore (`sendStaffInviteCore`). Un'email già di un genitore, di un'insegnante, di un'allieva o del referente si rifiuta, mai un cambio di ruolo.
- **Email di chi ha un accesso** (genitore, insegnante, allieva maggiorenne): scheda, `users` e Supabase cambiano insieme, dopo una conferma (`src/lib/auth/login-email.ts`).
- **Tentativi**: 5 su email + IP, 20 sulla sola email, 30 sul solo IP (vedi `docs/gotchas.md` §17.68). «Esci» chiude solo quel dispositivo; il cambio password chiude gli altri.
- **Impostazione password**: `/imposta-password`, unica per tutti i ruoli (primo accesso e recupero). Finché `app_metadata.password_set` non è `true` (lo scrive solo `setOwnPassword`, con la service role), una sessione nata da un link non apre nessuna area: proxy e `requireXxx()` mandano a `/imposta-password` (regola in `src/lib/auth/password-gate.ts`; chi è entrato con la password passa anche senza flag). `/parent/set-password` e `/teacher/set-password` restano solo come redirect per i link vecchi.
- **Recupero password**: `/password-dimenticata`, risposta identica per email registrate e non.
- **Account senza profilo attivo** (utente disattivato, genitore/insegnante nel Cestino, utente senza profilo): `requireXxx()` manda a `/auth/no-access` (logout) → `/accesso-non-attivo`. **Mai** `redirect("/login")`: il proxy rimanda gli autenticati alla dashboard e si crea un loop.
- **Cestino**: spostare un genitore/insegnante nel Cestino disattiva l'utente collegato; il ripristino lo riattiva.
- **Google sign-in rimosso**. `/auth/callback` e `/auth/confirm` non creano mai utenti: gli utenti nascono solo dall'invito admin.
- **Redirect `next`**: sempre validati con `safeNextPath` (`src/lib/auth/safe-next.ts`), allow-list per area del ruolo.

---

## 💶 Finanze e contabilità

### Entrate (`Payment`)
Tipologie (enum `FeeType`):
- `ASSOCIATION` - Quota associativa annuale
- `MONTHLY` - Quota mensile
- `TRIMESTER` - Quota trimestrale
- `STAGE` - Iscrizione stage
- `SHOWCASE_1` - Saggio 1ª rata
- `SHOWCASE_2` - Saggio 2ª rata
- `COSTUME` - Costumi/accessori
- `TRIAL_LESSON` - Lezione di prova
- `OTHER`

Metodi (enum `PaymentMethod`): `CASH`, `TRANSFER`, `POS`, `SUMUP_LINK` (V2), `OTHER`

Incassi e spese portano una **chiave di idempotenza** del modulo: lo stesso invio ripetuto salva una riga sola (vedi `docs/gotchas.md` §17.58)

### Uscite (`Expense`)
Tipologie (enum `ExpenseType`):
- `RENT` - Affitto palestra
- `TAX_F24` - F24 (IVA, INPS, ecc.)
- `UTILITY` - Utenze
- `COMPENSATION` - Compenso sportivo Giuseppina/insegnanti
- `COSTUME_PURCHASE` - Acquisto costumi per saggio
- `MATERIAL` - Materiale tecnico
- `INSURANCE` - Premio assicurativo
- `AFFILIATION` - Affiliazione Endas/CSEN
- `OTHER`

### Cashflow unificato (`CashflowEntry`)
Vista read-only che unisce entrate e uscite, con filtri per:
- Anno fiscale (gennaio-dicembre)
- Anno accademico (settembre-giugno)
- Mese
- Tipologia / causale
- Metodo di pagamento
- Ricerca testuale

### Compenso Giuseppina ⭐ FEATURE SPECIFICA
Monitoraggio automatico con:
- Soglia annuale **€15.000** (regime sportivo dilettantistico)
- Progress bar visibile in dashboard
- Alert al raggiungimento di 80%, 90%, 100%
- Storico compensi con data, importo, causale
- Report annuale esportabile per commercialista

### Ricevute — numerazione differenziata
Formato: `IAD/[anno-accademico]/[progressivo][suffisso]`

Suffissi:
- `n.196` → quote regolari (nessun suffisso, solo numero)
- `n.45/S` → quota saggio
- `n.4/C` → costume
- `n.4` → prestazione occasionale (compenso)

Ogni ricevuta:
- PDF generato con `@react-pdf/renderer`
- Logo IAD (da `BrandSettings`) in header
- Dati ASD completi
- Dati pagante (genitore o atleta maggiorenne)
- Dati beneficiario
- Descrizione causale + periodo coperto
- Importo, metodo pagamento, data
- **Dicitura detraibilità** per minori 5-18 anni (art. 15 TUIR), **solo se tutti i pagamenti coperti sono tracciabili** (bonifico, POS, link SumUp) **e l'allieva compie fra 5 e 18 anni nell'anno solare del pagamento** (criterio provvisorio, da confermare col commercialista: `DEDUCTION_AGE_RANGE`). Altrimenti → nessuna dicitura, solo una riga con il metodo di pagamento. Regola in `src/lib/payments/traceability.ts`; le ricevute già emesse non si rigenerano
- Salvata in Supabase Storage

### Ricevuta in bianco (template)
Sezione admin: "Genera ricevuta al volo" → form con campi minimi (pagante, importo, causale, data) → genera PDF con intestazione ASD precompilata. Serve per casi fuori sistema (es. pagamento occasionale non legato a un'atleta).

### Export contabile
- CSV/XLSX movimenti per anno fiscale (per commercialista)
- CSV/XLSX movimenti per anno accademico
- Report compensi Giuseppina
- Backup completo (tutte le tabelle) in ZIP annuale

---

## 🎭 Stage e Saggio

### Stage (evento occasionale)
- Admin crea stage con: titolo, data, orario, location, capienza, quota
- Visibile nell'area genitore
- Genitore si iscrive per i propri figli
- Pagamento manuale (contanti/bonifico/POS) registrato da admin, o (V2) SumUp link
- Export partecipanti PDF

### Saggio (evento annuale)
- Un saggio per `AcademicYear`
- Quota partecipazione in 2 rate (entro gennaio + entro aprile)
- Ogni atleta che partecipa ha:
  - Una o più **coreografie** (collegate ai corsi)
  - Uno o più **costumi** con costo separato
  - Eventuali accessori (scarpette specifiche, trucchi, ecc.)
- Gestione assegnazione costumi per gruppo
- Report partecipanti + pagamenti + costumi
- Stampabile elenco per backstage

---

## 📄 PDF generati dal sistema

- **Ricevuta sportiva** (sostituisce quelle scritte a mano!)
- **Ricevuta in bianco** (template precompilato)
- **Modulo iscrizione precompilato** (da stampare, firmare)
- **Modulo lezione di prova precompilato**
- **Certificazione detraibilità spese sportive minori** (per 730)
- **Registro presenze mensile** (per archivio ASD)
- **Export iscritti Endas** per tesseramento
- **Export iscritti CSEN** per tesseramento
- **Export iscritti generale**
- **Report finanziario annuale** (per commercialista)

Tutti generati con `@react-pdf/renderer`, formato A4, layout coerente con brand IAD (logo + colori da `BrandSettings`).

---

## 🎨 Brand Settings (logo caricabile)

Sezione `Impostazioni > Logo` in area admin. Giuseppina può:
- **Caricare il logo IAD** (upload in Supabase Storage; solo PNG o JPEG, i formati che i PDF sanno stampare)
- Sostituirlo in qualsiasi momento (versioning automatico)
- Caricare una favicon (generata da logo o separata)
- Configurare dati ASD mostrati in ricevute/email (nome, indirizzo, CF, IBAN bonifici, telefono, email, sito web)

Il frontend **legge sempre da DB**, non da file statici. Fallback a `public/placeholder-logo.svg` se mai nulla è caricato.

---

## 🚦 Fasi di sviluppo

Cronologia sprint completati (0, 1, 2, 7, 7.X, 3) + roadmap pianificata + stats cumulate: **`docs/sprints.md`**.

Filosofia:
- Modulare, sprint-by-sprint
- Schema-first per ogni feature
- Test manuale post-implementation prima del commit
- Stop naturali post-sprint, no marathons

Sprint più recente: **Sprint 3 Email** chiuso 22 aprile 2026 (vedi `docs/email-system.md`).

---

## 🧪 Testing

- **Unit**: Vitest per funzioni pure (validators, formatters, business logic, calcolo quote, numerazione ricevute)
- **Permessi**: ogni query e ogni server action comincia con la guardia del suo ruolo (`admin-queries-guard.test.ts`, `server-actions-guard.test.ts`); test sull'ambito dei dati dei genitori
- **Flussi interi**: nessun test automatico nel browser; si provano a mano con dati finti e database locale
- **Lint**: la base è **zero**, avvisi compresi. Una regola si spegne solo riga per riga, con il perché

A ogni PR girano i controlli di `.github/workflows/controlli.yml`: tipi e lint, test in UTC e in Europe/Rome, confronto fra schema e migration su un Postgres 17 vuoto, build con variabili finte. Il repo è pubblico: nessun segreto nel workflow. Se un nome di job cambia, va cambiato anche nel ruleset di `main`.

---

## 📝 Convenzioni Git

- Branch `main` protetto, deploy automatico su Vercel produzione
- Feature branch: `feat/nome-breve`, `fix/bug-breve`, `chore/...`, `docs/...`
- Commit convenzionali: `feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`
- PR con descrizione, checklist, screenshot UI
- Merge via **squash and merge** (history pulita)

---

## 🚨 Cose che Claude Code deve ricordare sempre

1. **Questo progetto gestisce dati di minori**: ogni decisione passa dal filtro "è sicuro? è necessario?"
2. **Giuseppina non è tecnica**: UI super chiara, messaggi in italiano senza gergo, conferme su azioni distruttive
3. **Italia, non USA**: date `dd/MM/yyyy`, euro `€`, virgola decimale, CAP italiano, province, codice fiscale
4. **ASD, non azienda**: "soci" non "clienti", "quote" non "abbonamenti", "ricevute" non "fatture" (no fattura elettronica nel MVP)
5. **Certificato medico scaduto = blocco assoluto**: l'atleta non può fare presenza. Punto.
6. **Quote non rimborsabili**: in nessun caso il sistema propone refund automatici
7. **Stop iperottimizzazione prematura**: non servono Redis, Kafka, microservizi. Next.js + Postgres + Vercel basta.
8. **Importi in centesimi (Int)**: mai floating point per soldi
9. **Dominio produzione**: `area.irpiniaartedanza.it` (non "portale", non "app")
10. **Interpretazione A** per iscrizioni: cartaceo + online convivono, stesso DB
11. **Doppia chiave temporale**: ogni entità finanziaria referenzia sia `academicYearId` che `fiscalYearId`
12. **Logo MAI inline**: sempre da `BrandSettings` (DB/Storage). Fallback a placeholder solo se non caricato
13. **Compenso Giuseppina** è una feature prima classe: soglia €15.000 monitorata, progress bar sempre visibile
14. **Endas/CSEN** non hanno API: solo export PDF per referenti
15. **Solleciti = 3 livelli di controllo**: config globale + override per-genitore + tasto manuale
16. **Mobile-first per /parent e /teacher**: queste aree sono pensate primariamente per smartphone. Tutti i componenti devono partire da mobile (375px base) e espandersi verso desktop. Area /admin è desktop-first. Touch target ≥44×44px ovunque. Testare sempre su viewport 375×667 prima di chiudere un task.
17. **Gotcha tecnici §17.x**: la collezione completa (28+ gotcha da Sprint 0 → Sprint 3 — Prisma, Next.js, Zod/RHF, shadcn, PDF, Vercel, UX, Settings, Domain) è in **`docs/gotchas.md`** con TOC per topic. Claude Code deve consultare `docs/gotchas.md` quando: (a) aggiunge feature con tecnologia già associata a un gotcha noto (Prisma migration, Next.js async API, Zod+RHF, ecc.), (b) sta per fare refactor su area nota per gotcha, (c) indaga un bug che potrebbe essere già documentato. §17.25-27 specifici del sistema email vivono in `docs/email-system.md`.
18. **Accesso area riservata**: creare un genitore o un insegnante non manda email (inviti espliciti); utenti senza profilo attivo vanno a `/auth/no-access`, mai a `/login`. Vedi sezione "🔑 Accesso all'area riservata".
19. **Il merge lo fa sempre Federico a mano**: a fine task non chiedere se unire la PR.

<!-- gotcha §17.1-17.28 migrati in docs/gotchas.md (v4.0, 2026-04-22) -->

---

## 📚 Documenti di riferimento

### Documenti split (v4.0, 2026-04-22)
- **`docs/gotchas.md`** — collezione completa gotcha tecnici §17.x con TOC per topic (Shadcn, Prisma, Next.js, Zod/RHF, Vercel/Build, PDF, UX, Settings, Domain)
- **`docs/email-system.md`** — Sprint 3 Email completo: architettura, 9 fasi, gotcha specifici (§17.25-27), file principali, env vars
- **`docs/sprints.md`** — cronologia sprint completati + roadmap pianificata + stats cumulate

### Documenti pre-esistenti
- `AGENTS.md` — contract stretto per agent-agnostic (Cursor / Codex / Continue / Copilot). Delega contesto a `CLAUDE.md`.
- `docs/PRD.md` — Requisiti funzionali completi
- `docs/architecture.md` — Decisioni architetturali (ADR)
- `docs/runbook.md` — Procedure operative
- `docs/legal/` — Moduli cartacei IAD ufficiali:
  - Modulo iscrizione maggiorenni 2025/26
  - Modulo iscrizione minorenni 2025/26
  - Modulo lezione di prova minorenni
  - Regolamento scuola 2025/26
  - Richiesta comodato palestra
- `prisma/schema.prisma` — source of truth schema DB

---

_Ultimo aggiornamento: 2026-09-14 · Versione 4.1 — Sprint onboarding: nuova sezione "🔑 Accesso all'area riservata" (inviti espliciti, `/imposta-password`, `/password-dimenticata`, `/accesso-non-attivo`, Google rimosso), riga Auth dello stack aggiornata. Versione 4.0 (2026-04-24) — Split tematico: gotcha §17.x migrati in `docs/gotchas.md` con TOC per topic, sistema email Sprint 3 in `docs/email-system.md`, cronologia sprint + roadmap in `docs/sprints.md`. CLAUDE.md ridotto da ~56k a ~18-20k chars, struttura cartelle rimossa (derivabile da `ls -R src/`). `AGENTS.md` aggiornato con nuovi puntatori. Nessun contenuto perso — tutto migrato e puntato dall'index "Documenti di riferimento"._
