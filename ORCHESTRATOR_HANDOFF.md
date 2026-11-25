# ORCHESTRATOR_HANDOFF.md — Projeto ARISBA Campo Limpo

> **Instrução para o Orquestrador (Carbon / Antigravity):**
> Você está assumindo a orquestração técnica deste repositório no início do **`D07` (Agenda de RIs, Unidade Fixa e Agendamentos)**.
> Leia primeiro o `CLAUDE.md` na raiz do projeto e siga estritamente o ciclo de execução por diff (`spec → clarify → plan → implement small diff → test → review → accept/reject → update state`).

---

## 1. Protocolo de Execução (Obrigatório)

Ciclo fechado por diff:
`spec → clarify → plan → implement small diff → test → review → accept/reject → update state`

**Regras de governança:**
- Execute **apenas um diff por vez**; nunca antecipe telas, migrations ou dependências de diffs futuros.
- Todo diff precisa fechar com as **4 verificações zeradas** (exit 0) antes do veredito `ACCEPT`:
  1. `npm run typecheck` (`tsc --noEmit`)
  2. `npm run lint` (`eslint .`)
  3. `npm test` (`vitest run`)
  4. `npm run build` (`next build` — **deve passar mesmo sem `.env.local`**)
- Não instale dependências fora do explicitamente autorizado no diff ativo.
- Atualize o bloco de estado ao final de cada `ACCEPT`.

---

## 2. Estado Atual do Projeto

    phase: SPEC
    spec_version: 1.0-frozen
    completed_diffs: [D01, D02, D03, D03-hotfix, D04, D05, D06, brand]
    active_diff: D07
    remaining_diffs: [D07, D08, D09, D10]

### Estado do Git e Ambiente Local
- **GitHub (pushed):** `D01` a `D06`, `D03-hotfix` (`202611250001_explicit_grants.sql`) e `brand` (logo ARISBA + ícones da marca).
- **Fora do git (ignorado/não rastreado intencionalmente):** `"arisba logo.png"` (arquivo fonte original de ~760 KB na raiz) e `.env.local` (ignorado no `.gitignore`).
- **Ambiente & Supabase Real:**
  - Projeto Supabase real criado e conectado via `.env.local` (URL + chave publishable; ignorado no `.gitignore`).
  - `.claude/launch.json` adicionado ao `.gitignore`.
  - Migrations do `D03` **e** `202611250001_explicit_grants.sql` já aplicadas no Supabase real.
- **Validação Manual Já Feita (Desktop / Chrome):**
  - Integração com Supabase real validada e login de produtor funcionando.
- **Pendência Registrada (Validação Manual do `D06` no Chrome):**
  - Onboarding completo, cadastro de nota fiscal manual e pela webcam, ação "Marcar como devolvida" e uso offline de `/prazos`.

### Stack Instalada
- **Core:** `next@16.4.6`, `react@19.3.1`, `typescript@6.0.3` (`strict: true`, `noUncheckedIndexedAccess: true`), `tailwindcss@4.3.5`, `zod@4.6.7`
- **Backend/Auth:** `@supabase/supabase-js@2.119.2`, `@supabase/ssr@0.12.7`
- **Offline/PWA:** `idb@8.0.4`, `fake-indexeddb@6.2.8` (dev), Service Worker manual em `public/sw.js` (`CACHE_VERSION = "v3"`, sem `next-pwa`/`serwist`)
- **Scanner (`D06`):** `@zxing/browser@^0.2.1` + `@zxing/library@^0.23.0`
- **Qualidade:** `vitest@5.1.1` (258 testes passando), `eslint@9.39.5` (com regra própria `script` + `no-undef` para `public/sw.js`)

---

## 3. Histórico de Diffs (`D01` a `D06` + `brand`)

| Diff | Status | Git | Entregáveis Principais |
| :--- | :--- | :--- | :--- |
| **`D01`** | `ACCEPT` | No GitHub | Bootstrap Next 16 + TS strict + Tailwind 4 + Vitest (`TZ=America/Bahia`) + `.env.example` + `"type": "module"`. |
| **`D02`** | `ACCEPT` | No GitHub | Domínio puro em `src/domain/` (`types.ts`, `deadlines.ts`, `nfe.ts`, `schemas.ts` + 63 testes): prazo +365d corridos em `America/Bahia`, semáforo, marcos `90/60/30/7`, validador `chNFe` módulo 11 offline e schemas Zod v4. |
| **`D03`** | `ACCEPT` | No GitHub | Migrations SQL (`202611240001_initial_schema.sql`, `202611240002_rls_and_storage.sql`), tipagem `src/lib/database.types.ts` e testes estáticos de segurança (`src/lib/database.schema.test.ts`). 7 tabelas com RLS + 2 buckets privados (`receipts`, `nfe-photos`). |
| **`D03-hotfix`** | `ACCEPT` | No GitHub | `supabase/migrations/202611250001_explicit_grants.sql` + 53 testes em `src/lib/database.schema.test.ts` — privilégios explícitos (`GRANT`/`REVOKE`) alinhados ao menor privilégio e às policies RLS. |
| **`D04`** | `ACCEPT` | No GitHub | Clients Supabase (`src/lib/supabase/`), `src/proxy.ts` (convenção Next 16), regras puras `src/lib/auth/routing.ts`, dupla proteção (`requireRouteAccess`), login Email/Senha + Magic Link (`/login`, `/auth/callback`, `/auth/signout`), onboarding (`/onboarding`) e `/inicio` + `/admin`. |
| **`D05`** | `ACCEPT` | No GitHub | Manifest (`src/app/manifest.ts`), `public/sw.js`, `src/lib/offline/db.ts` (`arisba-offline` com `fake-indexeddb`), `/offline`, navegação mobile (`producer-bottom-nav.tsx`), `offline-banner.tsx` e Guia de Preparo estático/offline (`/guia`). |
| **`D06`** | `ACCEPT` | No GitHub | Controle de Prazos (`/prazos`), scanner `chNFe` (QR/barcode) + fallback manual, fila FIFO (`by_seq` v2) e motor de sync offline (`IndexedDB <-> Supabase`), cache shell sem PII no `sw.js` e limpeza no logout. |
| **`brand`** | `ACCEPT` | No GitHub | Logo oficial `public/brand/arisba-logo.png` (600x311), 4 ícones PNG RGB24 opacos com a folha da marca sobre fundo branco (`scripts/generate-brand-assets.ps1` via `System.Drawing`, removendo `scripts/generate-icons.mjs`), `<BrandLogo />` (`unoptimized`) em 7 páginas e `sw.js` `v3` com `/brand/*` em precache + cache-first. |

---

## 4. Decisões Arquiteturais e Invariantes (NÃO QUEBRAR)

1. **Next 16 usa `src/proxy.ts` (não `src/middleware.ts`).**
   - `/guia`, `/offline`, `/manifest.webmanifest`, `/sw.js`, `/icons/*` e imagens públicas (`/brand/*`) ficam fora do matcher e públicos.
   - `/guia`, `/offline` e `/manifest.webmanifest` **devem continuar saindo como estáticos (`○`)** no `next build`; rotas autenticadas continuam dinâmicas (`ƒ`).
2. **Build sem `.env.local`:** rotas autenticadas chamam `cookies()` antes de ler variáveis de ambiente para evitar falha de pré-renderização estática. Mantenha esse padrão.
3. **Segurança, Permissões e Auth:**
   - Identidade verificada com `getClaims()` no servidor (não confiar em `getSession()`).
   - `sanitizeNextPath` bloqueia open redirects e caracteres de controle.
   - `POST /auth/signout` valida `Origin`, limpa IndexedDB + caches de shell no cliente e responde `303`.
   - Onboarding nunca envia `role` e valida que uma linha foi atualizada (detecta bloqueio silencioso do RLS).
   - Permissões explícitas (`GRANT`) devem ser mantidas alinhadas às policies RLS (`202611250001_explicit_grants.sql`).
4. **Regras de Domínio e Banco:**
   - **Proibido scraping da SEFAZ-BA.** Leitura da NF-e é 100% offline via `chNFe` (44 dígitos, módulo 11) + fallback manual.
   - Se `chNFe` for informada, ano/mês da `emission_date` devem bater com a chave (`schemas.ts`).
   - Nunca enviar `due_date` em INSERT/UPDATE de `nfe_records` (coluna `GENERATED ALWAYS AS (emission_date + 365) STORED`).
   - Marcos de alerta atrasados não disparam retroativamente (`getPendingAlertMilestone` olha apenas o marco mais urgente atingido).
   - `appointments` não permite `DELETE` via API (apenas cancelar `scheduled → cancelled` pelo produtor; admin faz `checked_in` e carimba `checked_in_at`/`checked_in_by` via trigger). RIs com agendamentos são desativados (`is_active = false`).
   - Storage isola arquivos na pasta `<auth.uid()>/...`.
5. **Privacidade Offline & Compatibilidade iOS Safari:**
   - **Nunca** colocar HTML com dados privados (PII) no Cache Storage do Service Worker. Páginas autenticadas offline (como `/prazos`) servem apenas casca sem PII; dados do produtor ficam no **IndexedDB** e são limpos no logout.
   - `sw.js` (`CACHE_VERSION = "v3"`) recria respostas com `cleanResponse` para evitar erro de redirect no Safari, serve `/brand/*` e `/icons/*` em `cacheFirst`, ignora requisições RSC (`?_rsc=`), ignora métodos não-GET e ignora outras origens (Supabase).
   - `<BrandLogo />` mantém `unoptimized` para carregar `/brand/arisba-logo.png` diretamente do cache do SW sem depender de `/_next/image` online.
   - Ícones PNG permanecem RGB opacos (iOS pinta transparência de preto).
   - Toda barra fixa/banner respeita `env(safe-area-inset-*)` e alvos de toque `>= 48px`.

---

## 5. Pendências Rastreadas & Tech Debt

### Pendências de Validação Manual
- **`D06` no Chrome (contra Supabase real):** onboarding completo, cadastro de nota fiscal manual e pela webcam, ação "Marcar como devolvida" e uso offline de `/prazos`.

### Tech Debt Rastreado
- **`D09` (Push em celular compartilhado):** `push_subscriptions.endpoint` possui `UNIQUE` global. No `D09`, implementar RPC `SECURITY DEFINER` (ou rota server-side) para reatribuir o `endpoint` ao usuário logado sem falhar por RLS.
- **Pós-MVP:** Magic Link atual usa PKCE (falha se aberto em navegador interno do app de e-mail). Migração para `token_hash` + `verifyOtp` registrada apenas para pós-MVP.

---

## 6. Roadmap Restante (`D07` a `D10`)

- **`D07` (ATIVO) — Agenda de RIs, Unidade Fixa e Agendamentos (`/agenda`):**
  - Listagem de `receiving_events` filtrada por município (com cache offline em IndexedDB), card fixo com endereço/horário da Unidade Fixa da ARISBA e formulário de agendamento (volumes por `lavaveis`, `nao_lavaveis`, `tampas_secundarias`, soma `> 0`, validação de data igual à do RI).
  - Listagem e cancelamento (`scheduled → cancelled`) dos próprios agendamentos.
  - Casca SSR sem PII para suporte offline consistente com `/prazos`.
  - Ativar item **Agenda** na `producer-bottom-nav.tsx` e atalho em `/inicio`.

- **`D08` — Carteira de Comprovantes Offline (`/comprovantes`):**
  - Upload de foto/PDF (compressão client-side para imagens) para o bucket privado `receipts/<uid>/...` + registro em `public.receipts` (com vínculo opcional a um `appointment` do próprio usuário).
  - Cache binário local em `receipt_blobs` (IndexedDB) para visualização garantida em modo avião durante fiscalização da ADAB.
  - Reutilizar o componente de upload comprimido para foto opcional da NF-e (`nfe-photos/<uid>/...`), se mantido enxuto.
  - Ativar item **Comprovantes** na `producer-bottom-nav.tsx`.

- **`D09` — Alertas In-App + Web Push (VAPID) + Cron Edge Function:**
  - Banner in-app de prazos críticos (`<= 30d` e vencidos).
  - Opt-in Web Push com instrução amigável no iOS (exige app instalado na Tela de Início).
  - Resolver reatribuição de `push_subscriptions.endpoint` via RPC/server-side para celulares compartilhados.
  - Edge Function (`supabase/functions/`) para disparo agendado dos marcos `90/60/30/7` dias gravando em `nfe_alert_logs` sem duplicatas.

- **`D10` — Painel Operacional ARISBA (`/admin`):**
  - CRUD de `receiving_events` (criar, editar, desativar `is_active = false`).
  - Tabela de `appointments` filtrável por RI/município/status, exibindo dados do produtor (`profiles`) e volumes totais previstos.
  - Ação de check-in (`scheduled → checked_in`, permitindo ajustar volumes reais entregues).
  - Exportação CSV em **UTF-8 com BOM** (`\uFEFF`) para abertura limpa no Excel.