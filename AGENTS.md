<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Project Context

IAD Portale — gestionale web per A.S.D. Irpinia Arte Danza (Montella, AV).
Per contesto completo, leggere `CLAUDE.md` (stack, schema, convenzioni, principi). I gotcha tecnici §17.x sono ora in `docs/gotchas.md` (split v4.0 del 2026-04-24).

## Stack Core

- Next.js 16 Turbopack + React 19 + TypeScript strict
- Tailwind v4 + shadcn/ui (tokens in `src/app/globals.css`)
- Prisma 6 + Postgres Supabase. **RLS spenta di proposito**: i permessi stanno nel codice, vedi «Security Constraints»
- Auth Supabase + Storage (`brand` pubblico, tutti gli altri bucket privati)
- Resend API per email + webhook svix

## Comandi Essenziali

- `npm run dev` — dev server (porta 3000)
- `npm run build` — production build + TS check
- `npm run lint` — zero errori e zero avvisi: la base è 0, un solo avviso ferma la PR
- `npm run type-check` · `npm test` — da provare anche con `TZ=UTC` e `TZ=Europe/Rome`
- `npm run db:migrate -- --name <nome>` — crea migration e applica (solo Postgres locale, vedi `scripts/guard-local-db.mjs`)
- `npm run db:deploy` — applica le migration in produzione
- `npm run db:seed` — popola DB con dati base (solo Postgres locale)
- `npm run db:studio` — DB GUI (con `.env.local` può essere la produzione!)
- `npx dotenv -e .env.local -- npx tsx scripts/test-email.ts <email>` — test invio Resend

## Convenzioni Commit

- Tipi: `feat(sprint-N.M):`, `fix(area):`, `docs:`, `refactor:`, `chore:`
- Commit separati per feature distinte
- Messaggi in italiano, descrittivi (non "update" generico)
- No commit messages con body che cita Claude/AI tooling

## Security Constraints

- MAI committare `.env` / `.env.local` (gitignore copre `.env*`)
- Env vars prod via Vercel Dashboard Environment Variables, MAI con virgolette
- Schema destructive migration: usa `prisma migrate diff --script` per bypass
  AI safety gate Prisma 6 non-interactive
- `RESEND_API_KEY` serve anche alla build: `src/lib/resend/client.ts` si ferma al caricamento se manca (in CI basta un valore finto)
- `CRON_SECRET` obbligatorio: senza, i cron rispondono 500 e non fanno niente. L'header `x-vercel-cron` non autorizza
- Ogni export di un file `"use server"` comincia con la guardia del suo ruolo; un'eccezione si scrive per nome in `src/app/server-actions-guard.test.ts`
- Nessun `GRANT` a `anon`/`authenticated`: con la RLS spenta è la Data API chiusa a proteggere le tabelle (`docs/gotchas.md` §17.46)
- Nessun segreto in `.github/workflows`: il repo è pubblico
- Webhook endpoints: HMAC signature verify obbligatoria (svix per Resend)

## Documenti di Riferimento

- `CLAUDE.md` — contesto progetto + principi stabili (index dei docs)
- `docs/gotchas.md` — gotcha tecnici §17.x (Prisma, Next.js, Zod/RHF, shadcn, PDF, Vercel, UX, Settings, Domain) con TOC per topic
- `docs/email-system.md` — Sprint 3 Email completo (architettura + 9 fasi + gotcha §17.25-27 + file principali + env vars)
- `docs/sprints.md` — cronologia sprint completati + roadmap pianificata
- `docs/PRD.md` — product requirements
- `docs/architecture.md` — decisioni architetturali (ADR)
- `prisma/schema.prisma` — source of truth schema DB
- `/admin/email-templates` — edit runtime testi email Giuseppina
