# IAD Portale

> Gestionale web per A.S.D. IAD Irpinia Arte Danza (Montella, AV)
> **Dominio produzione**: https://area.irpiniaartedanza.it

---

## 🎯 Cosa è

Sistema di gestione per una scuola di danza ASD:
- **Admin** (Giuseppina): gestione completa anagrafiche, presenze, pagamenti, finanze, ricevute, tesseramenti
- **Insegnanti**: interfaccia minimale per segnare presenze del proprio corso
- **Genitori**: area riservata con iscrizioni stage/saggio, consultazione pagamenti/presenze/scadenze

Sostituisce il workflow cartaceo + gestione contabilità su Drive.

---

## 🏗️ Stack

- **Next.js 16** (App Router, Server Components, React 19)
- **TypeScript** strict
- **shadcn/ui + Tailwind CSS v4 + Radix UI**, icone **Lucide React**
- **Geist Sans + Geist Mono** (font)
- Tema **scuro** di partenza, chiaro a scelta dal menu utente
- **Prisma 6** + **Supabase Postgres** (Ireland, eu-west-1)
- **Supabase Auth**; tutte le email partono da **Resend**, mai dall'SMTP di Supabase
- **React Hook Form** + **Zod** (validation)
- **Sonner** (toast), **Recharts** (grafici)
- **@react-pdf/renderer** (ricevute, bilancio, schede)
- Date con `Date` e `Intl` (nessuna libreria)

Hosting su **Vercel**, versioning su **GitHub**, secrets in **1Password**.

---

## 📁 Struttura

```
iad-portale/
├── CLAUDE.md              ← contesto per Claude Code (leggi SEMPRE prima)
├── README.md              ← questo file
├── .github/workflows/     ← controlli automatici a ogni PR
├── content/privacy.md     ← informativa mostrata a /privacy
├── docs/
│   ├── PRD.md             ← requisiti funzionali
│   ├── architecture.md    ← ADR (decisioni architetturali)
│   ├── email-system.md    ← email: modelli, invii, webhook
│   ├── gotchas.md         ← trappole tecniche già incontrate (§17.x)
│   └── runbook.md         ← procedure operative
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts
├── scripts/               ← guardia sul database, prova di invio email
└── src/
    ├── proxy.ts           ← sessione e ruolo su ogni pagina (ex middleware)
    ├── app/
    │   ├── (public)/      ← login, password dimenticata, privacy
    │   ├── (account)/     ← scelta password, secondo fattore
    │   ├── (admin)/       ← gestione completa
    │   ├── (card-manager)/← referente tessere
    │   ├── (teacher)/     ← area insegnante (presenze)
    │   ├── (parent)/      ← area genitori
    │   └── api/           ← cron, webhook, download
    ├── components/        ← ui/ sono i componenti shadcn
    ├── lib/               ← regole, query condivise, PDF, email
    └── test/              ← controlli sul sorgente, comuni a tutto il progetto
```

---

## 🚀 Setup locale (prima volta)

### 1. Clona e installa

```bash
git clone git@github.com:irpinia-arte-danza/iad-portale.git
cd iad-portale
npm install
```

### 2. Configura le variabili d'ambiente

```bash
cp .env.example .env.local
# Compila con i valori reali da 1Password:
# - SUPABASE_*, DATABASE_URL, DIRECT_URL
# - RESEND_API_KEY (senza, la build si ferma)
# - CRON_SECRET (senza, i cron rispondono 500 e non fanno niente)
```

### 3. Applica migrations e seed

```bash
# Un Postgres sul proprio computer, non il DB Supabase (che è la produzione)
createdb -U postgres iad_dev
export DATABASE_URL="postgresql://postgres@localhost:5432/iad_dev"
export DIRECT_URL="$DATABASE_URL"

npm run db:migrate              # applica lo schema al DB locale
npm run db:seed                 # popola dati di test
npm run db:studio               # ispeziona i dati (GUI)
```

Le variabili esportate nel terminale vincono su `.env.local`, che può puntare
alla produzione. `db:migrate` e `db:seed` controllano `DATABASE_URL` e
`DIRECT_URL` e si fermano se l'host non è `localhost` o `127.0.0.1`
(`scripts/guard-local-db.mjs`); `db:studio` non ha questo controllo.

### 4. Avvia dev server

```bash
npm run dev
# → http://localhost:3000
```

---

## 🎨 Theming con shadcn

Il progetto usa shadcn/ui con CSS variables (`src/app/globals.css`). Il tema è
scuro per tutti; chi vuole il chiaro lo sceglie dal menu utente, e la scelta
resta sul dispositivo (`next-themes`, localStorage).

Logo e dati dell'associazione vengono da `BrandSettings` (Impostazioni).

---

## 🔐 Setup Supabase (una tantum)

In Supabase Dashboard:

1. **Auth**: nessun modello e nessun SMTP da configurare, le email le manda il
   portale con Resend. «Email OTP Expiration» a 86400 (`docs/gotchas.md` §17.35)
2. **Storage → Buckets**:
   - `brand` (**pubblico**, solo i loghi)
   - `medical-certificates`, `receipts`, `consents`, `affiliation-cards`
     (**privati**: i file passano dal portale, mai da un link diretto)
3. **Tabelle: RLS spenta di proposito.** Il portale parla col database solo da
   Prisma, lato server. La Data API di Supabase è chiusa dai `REVOKE` della
   migration `20261010090000_revoke_data_api_grants`: nessun `GRANT` a `anon` o
   `authenticated` (`docs/gotchas.md` §17.46)

Dettagli in `docs/runbook.md`.

---

## 🧪 Comandi utili

```bash
npm run dev               # avvia dev server
npm run build             # build produzione
npm run lint              # ESLint: zero errori e zero avvisi
npm run type-check        # controllo dei tipi
npm run test              # Vitest

npm run db:migrate -- --name x  # crea migration da modifica schema (solo DB locale)
npm run db:deploy         # applica le migration pendenti (PRODUZIONE)
npm run db:generate       # rigenera client Prisma
npm run db:studio         # GUI sui dati (con .env.local può essere la PRODUZIONE)
npm run db:seed           # esegui seed (solo DB locale)

npx shadcn@latest add [component]  # aggiungi componente shadcn
```

---

## 📦 Deploy

- **Branch `main`** → deploy automatico Vercel su https://area.irpiniaartedanza.it
- **PR** → controlli automatici su GitHub (`.github/workflows/controlli.yml`):
  tipi e lint, test in UTC e in Europe/Rome, confronto fra schema e migration,
  build. Nessun segreto nel workflow: il repo è pubblico
- **Anteprime Vercel** delle PR: oggi saltate (Ignored Build Step)
- **Migration** → `npm run db:deploy` a mano: il deploy non le applica
- **Rollback** → Vercel Dashboard → Deployments → Promote precedente

---

## 🔒 Sicurezza (dati di minori!)

1. **Mai committare** `.env*` (eccetto `.env.example`)
2. **Mai loggare** CF, indirizzi, telefoni
3. **Chi vede cosa lo decide il server**: ogni pagina e ogni server action
   comincia con la guardia del suo ruolo (`requireAdmin()`, `requireTeacher()`,
   `requirePortalAccess()`…), e due test lo controllano. RLS spenta di
   proposito, vedi sopra
4. **Secondo fattore obbligatorio** per gli admin
5. **Audit log** su azioni critiche
6. **Accessi condivisi** via 1Password vault IAD

---

## 👥 Contatti e accessi

- **Owner**: Giuseppina Ciociola — info@irpiniaartedanza.it
- **Developer**: Federico Passaro
- **1Password vault**: `IAD - Irpinia Arte Danza`

---

## 📚 Documentazione

Prima di modificare qualsiasi cosa:

1. **`CLAUDE.md`** — contesto + convenzioni + regole non negoziabili
2. **`docs/PRD.md`** — requisiti funzionali e roadmap sprint
3. **`docs/architecture.md`** — ADR (decisioni architetturali)

---

_Ultimo aggiornamento: 2026-12-31_
