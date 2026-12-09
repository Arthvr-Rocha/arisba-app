# ORCHESTRATOR_HANDOFF.md — Projeto ARISBA Campo Limpo

> **Instrução para o Orquestrador (Carbon / Antigravity):**
> **Roadmap do MVP (`D01`–`D10`) concluído.** **Fase 2 — Comprovante de Devolução** (`.scratch/comprovante-devolucao/`) **implementada e em produção: tickets `01` a `08`** (migrations até `202611270007` no Supabase real). Não há diff ativo. Pendências manuais na seção 5.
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

    phase: FASE_2_COMPROVANTE
    spec_version: 1.0-frozen (MVP) + .scratch/comprovante-devolucao/spec.md (Fase 2)
    completed_diffs: [D01, D02, D03, D03-hotfix, D04, D05, D06, brand, D07, D08, D09, D10, F2-01, xlsx, F2-02, F2-03, F2-04, F2-05, F2-08, F2-06, F2-07, F1.5-A]
    active_diff: none
    remaining_diffs: []

### Estado do Git e Ambiente Local
- **No GitHub (`origin/main`, push em 27/11/2026 até `09827a0`, mais a nota de handoff seguinte):** tudo do MVP (`D01`–`D10`, `D03-hotfix`, `brand`) e da Fase 2 aceita: `F2-01` (`33b604a`), planilha `.xlsx` (`729cc39`) e `F2-02` (`4cf9a1f`).
- **Produção (Vercel, time "Arisbna", plano Hobby):** projeto `arisba-app` ligado ao GitHub; **cada push na `main` publica sozinho**. Endereço público: **`https://arisba-app.vercel.app`** (desde 09/12/2026 é o **Site URL** do Supabase Auth, com `https://arisba-app.vercel.app/**` nas Redirect URLs). `https://arisba-app-arisbna.vercel.app` e as prévias de branch ficam atrás do login da Vercel (Vercel Authentication): não divulgar. Variáveis públicas `NEXT_PUBLIC_*` configuradas. Conferido em 27/11/2026 com o deploy de `69aabdc`: `/admin` carrega Agendamentos e Comprovantes.
- **`F2-01` (papel Operador):** migrations `202611270001` e `202611270002` **aplicadas no Supabase real em 27/11/2026** (SQL Editor, execuções separadas). Conferido no banco: enum com `arisba_operator`, `is_arisba_staff()` sem EXECUTE para `anon`, trigger com "é staff" + trava de cancelamento, policies `*_staff` no lugar das `*_admin` de leitura/Check-in e escrita de RIs ainda `*_admin`. Falta trocar o papel do encarregado (seção 5).
- **Fora do git (ignorado/não rastreado intencionalmente):** `"arisba logo.png"` (arquivo fonte original de ~760 KB na raiz), `.env.local`, `.claude/` e `supabase/.temp/` (ignorados no `.gitignore`, exceto o logo, que só fica fora do staging).
- **Ambiente & Supabase Real:**
  - Projeto Supabase real criado e conectado via `.env.local` (URL + chave publishable; ignorado no `.gitignore`).
  - `.claude/` adicionado ao `.gitignore` (config local e prompts de diff).
  - Migrations do `D03`, `202611250001_explicit_grants.sql` **e** `202611250002_upsert_push_subscription.sql` (`D09`) já aplicadas no Supabase real.
  - **`D09` em produção (25/11/2026):** Edge Function `send-deadline-alerts` publicada com `--no-verify-jwt` (autentica por `CRON_SECRET`); segredos da função `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (= URL do projeto, sem e-mail) e `CRON_SECRET`; segredo do agendador no Vault (`arisba_cron_secret`); job `pg_cron` `arisba-send-deadline-alerts` em `'0 11 * * *'` (08h America/Bahia) via `net.http_post` com Bearer lido de `vault.decrypted_secrets`.
  - Snippets do SQL Editor renomeados em ordem (`01`–`05` + `Teste`). O snippet `05` contém o `CRON_SECRET` (mantido por decisão do usuário).
- **Validação Manual Já Feita (Desktop / Chrome contra Supabase real):**
  - Login de produtor e integração com Supabase real.
  - **`D08` (`/comprovantes`) validado no Supabase real:** envio comprimido, armazenamento no Storage/banco, abertura sem internet (`receipt_blobs`) e exclusão funcionando.
  - **`D09` validado no Supabase real:** Edge Function `401` sem segredo e `200` com segredo (também via `pg_net`); opt-in no Chrome/Windows gravou a inscrição pela RPC; push de teste entregue (WNS `201`) e exibido no aparelho.
- **Pendências Registradas (Validação Manual no Chrome):**
  - `D06`: cadastro de nota fiscal pela webcam, ação "Marcar como devolvida" e uso offline completo de `/prazos`.
  - `D07`: listagem/filtro de RIs, agendamento em RI e Unidade Fixa, cancelamento e leitura offline de `/agenda`.

### Stack Instalada
- **Core:** `next@16.4.6`, `react@19.3.1`, `typescript@6.0.3` (`strict: true`, `noUncheckedIndexedAccess: true`), `tailwindcss@4.3.5`, `zod@4.6.7`
- **Backend/Auth:** `@supabase/supabase-js@2.119.2`, `@supabase/ssr@0.12.7`
- **Offline/PWA:** `idb@8.0.4`, `fake-indexeddb@6.2.8` (dev), Service Worker manual em `public/sw.js` (`CACHE_VERSION = "v3"` + `?build=<id>` por deploy, sem `next-pwa`/`serwist`), IndexedDB `arisba-offline` `v4`
- **Scanner (`D06`):** `@zxing/browser@^0.2.1` + `@zxing/library@^0.23.0`
- **QR do Comprovante (`F2-06`):** `qrcode-generator@2.0.4` (versão exata, MIT, sem dependências) — gerar QR offline com correção de erro confiável.
- **Web Push (`D09`):** zero dependências — VAPID ES256 (RFC 8292) + `aes128gcm` (RFC 8291/8188) com `crypto.subtle` em `supabase/functions/_shared/`
- **Animações (D-10):** `motion@14.14.0` (versão exata, `MotionConfig reducedMotion="user"`)
- **Qualidade:** `vitest@5.1.1` (49 suítes / 887 testes passando), `eslint@9.39.5` (com regra própria `script` + `no-undef` para `public/sw.js`)

---

## 3. Histórico de Diffs (`D01` a `D10` + `brand`)

| Diff | Status | Git | Entregáveis Principais |
| :--- | :--- | :--- | :--- |
| **`D01`** | `ACCEPT` | No GitHub | Bootstrap Next 16 + TS strict + Tailwind 4 + Vitest (`TZ=America/Bahia`) + `.env.example` + `"type": "module"`. |
| **`D02`** | `ACCEPT` | No GitHub | Domínio puro em `src/domain/` (`types.ts`, `deadlines.ts`, `nfe.ts`, `schemas.ts` + 63 testes): prazo +365d corridos em `America/Bahia`, semáforo, marcos `90/60/30/7`, validador `chNFe` módulo 11 offline e schemas Zod v4. |
| **`D03`** | `ACCEPT` | No GitHub | Migrations SQL (`202611240001_initial_schema.sql`, `202611240002_rls_and_storage.sql`), tipagem `src/lib/database.types.ts` e testes estáticos de segurança (`src/lib/database.schema.test.ts`). 7 tabelas com RLS + 2 buckets privados (`receipts`, `nfe-photos`). |
| **`D03-hotfix`** | `ACCEPT` | No GitHub | `supabase/migrations/202611250001_explicit_grants.sql` + 53 testes em `src/lib/database.schema.test.ts` — privilégios explícitos (`GRANT`/`REVOKE`) alinhados ao menor privilégio e às policies RLS. |
| **`D04`** | `ACCEPT` | No GitHub | Clients Supabase (`src/lib/supabase/`), `src/proxy.ts` (convenção Next 16), regras puras `src/lib/auth/routing.ts`, dupla proteção (`requireRouteAccess`), login Email/Senha + Magic Link (`/login`, `/auth/callback`, `/auth/signout`), onboarding (`/onboarding`) e `/inicio` + `/admin`. |
| **`D05`** | `ACCEPT` | No GitHub | Manifest (`src/app/manifest.ts`), `public/sw.js`, `src/lib/offline/db.ts` (`arisba-offline` com `fake-indexeddb`), `/offline`, navegação mobile (`producer-bottom-nav.tsx`), `offline-banner.tsx` e Guia de Preparo estático/offline (`/guia`). |
| **`D06`** | `ACCEPT` | No GitHub | Controle de Prazos (`/prazos`), scanner `chNFe` (QR/barcode) + fallback manual, fila FIFO (`by_seq` v2) e motor de sync offline (`IndexedDB <-> Supabase`), cache shell sem PII no `sw.js` e limpeza no logout. |
| **`brand`** | `ACCEPT` | No GitHub | Logo oficial `public/brand/arisba-logo.png` (600x311), 4 ícones PNG RGB24 opacos com a folha da marca sobre fundo branco (`scripts/generate-brand-assets.ps1` via `System.Drawing`, removendo `scripts/generate-icons.mjs`), `<BrandLogo />` (`unoptimized`) em todas as páginas e `sw.js` `v3` com `/brand/*` em precache + cache-first. |
| **`D07`** | `ACCEPT` | No GitHub (`c0486a5`) | Agenda (`/agenda` sem PII SSR): calendário de RIs por município, cartão da Unidade Fixa da ARISBA, agendamento por categoria e cancelamento (`scheduled → cancelled`), IndexedDB `v3` (`appointments` + compatibilidade forward com `VersionError`), `<dialog>` nativo (`ConfirmDialog`), SW por build (`/sw.js?build=<id>`) e helpers offline compartilhados (`resolveOfflineUserId`, `requestShellCache`, `useOnlineStatus`). |
| **`D08`** | `ACCEPT` | No GitHub | Carteira de Comprovantes (`/comprovantes` sem PII SSR): upload de foto comprimida via `<canvas>` (`<= 1600px`, JPEG `0.82` com fundo branco, zero deps) ou PDF (`<= 10 MB`) para `receipts/<uid>/...`, guarda mínima legal ADAB (+365d), IndexedDB `v4` (`receipts` + `receipt_blobs`) com abertura em modo avião, remoção de órfão no Storage em falha de `INSERT`, visualizador `<dialog>` com revogação segura de Object URL e barra inferior completa (5 abas). Validado no Supabase real. |
| **`D09`** | `ACCEPT` | No GitHub | Alertas: banner in-app offline (`deadline-alert-banner.tsx` em `/inicio` e `/offline`, que segue `○`), opt-in Web Push em `/prazos` (5 estados + guia de instalação no iOS, permissão só no clique), RPC `SECURITY DEFINER` `upsert_push_subscription` (reatribui endpoint em celular compartilhado), limpeza da inscrição no logout, `sw.js` com `push`/`notificationclick` (só caminhos internos; foca sem recarregar se já está no destino), Edge Function `send-deadline-alerts` (marco mais urgente, log só após push 2xx, 404/410 apaga inscrição, `CRON_SECRET` em tempo constante) e trava `src/lib/env-example.test.ts` contra segredos no `.env.example`. Validado no Supabase real. |
| **`F1.5-A`** | `ACCEPT` | Local | **Fixes de campo + tokens MD3 + animações (`motion@14.14.0`)**: escala uniforme da assinatura em telas 2:1 (`strokesToSignaturePath`), `AdminDialog` e quadro de assinatura maiores no celular, normalização do sufixo `-BA` na Agenda do Produtor, tokens `--color-surface`/`surface-card`/`hero-card`, botões pílula, barra inferior MD3 com pílula ativa e animações respeitando `prefers-reduced-motion`. |
| **`F2-07`** | Feito | No GitHub | **Planilha e busca do Gestor**: planilha com previsão × recebido (un e kg por grupo), Nº e situação do Comprovante, CPF/CNPJ, Recebido por e Portador; busca pelo Nº do Comprovante no `/admin`. Sem migration. |
| **`F2-06`** | Feito | No GitHub | **Verificação pública e QR**: RPC `verify_return_receipt` (anon, só campos permitidos) em `202611270007`; página `/verificar/<código>`; QR offline com `qrcode-generator@2.0.4` (justificado; teste decodifica com ZXing) na Carteira e no PDF. |
| **`F2-08`** | Feito | No GitHub | **Assinaturas com o dedo** no Check-in ("Devolvido por" e "Recebido por"): `src/domain/signature.ts` + `src/components/signature.tsx` (canvas, sem biblioteca); `202611270006_receipt_signatures.sql` (colunas + RPC de 7 parâmetros). Aparecem no `/admin` e no Comprovante/PDF. |
| **`F2-05`** | Feito | No GitHub | **Comprovante na Carteira** (via do Produtor): IndexedDB `v5` com `return_receipts` (limpa no logout); Carteira lista Emitidos (selo ARISBA, válido/cancelado) e Anexados por data; documento no formato do Talão com **"Salvar em PDF / Imprimir"** (impressão do navegador, A4, offline, sem biblioteca). Sem migration. |
| **`F2-03+04`** | `ACCEPT` | No GitHub | **Comprovante de Devolução** (tickets 03 e 04 juntos): domínio `src/domain/receiving-groups.ts`; `202611270004_return_receipts.sql` (tabela `return_receipts`, RPCs `check_in_appointment`/`undo_check_in` só staff, número `ARISBA-AAAA-NNNNNN` por ano, Código de Verificação 130 bits, trigger recusa Check-in/desfazer por UPDATE direto, previsão não é sobrescrita); diálogo de Check-in no formato do Talão e Comprovante na lista do `/admin`. PGlite 97/97. Migration **aplicada no Supabase real em 27/11/2026** e conferida (RLS, policies só SELECT, RPCs só para authenticated, gerador de código interno, trigger). |
| **`F2-02`** | `ACCEPT` | No GitHub (`4cf9a1f`) | **CPF/CNPJ do Produtor** (D-14): validador offline `src/domain/cpf-cnpj.ts` (opção **CPF ou CNPJ** escolhida na tela, máscara e tamanho por tipo, componente `src/components/cpf-cnpj-field.tsx`); `profiles.cpf_cnpj` (11/14 dígitos, check) + `GRANT update (cpf_cnpj)` + `appointments_insert_own` exige CPF/CNPJ no perfil (`202611270003`); agenda pede o campo só quando falta (IndexedDB guarda só o "tem/não tem"); página **Meus dados** (`/perfil`). Verificado em Postgres local (PGlite). Migration **aplicada no Supabase real em 27/11/2026** e conferida (coluna, check, GRANT de coluna, policy de INSERT). |
| **`xlsx`** | `ACCEPT` | No GitHub (`729cc39`) | Exportação do `/admin` trocada de CSV para **planilha Excel (.xlsx)** sem dependências (`src/lib/admin/xlsx.ts` + `appointments-export.ts`; `csv.ts` removido). Motivo: CSV com `;` caía na coluna A em Excel en-US. Botão "Exportar planilha (Excel)"; permissão `exportSpreadsheet`. Aberto no Excel real via COM: 15 colunas, datas `dd/mm/aaaa`, números, cabeçalho em negrito, filtro e linha 1 fixa. |
| **`F2-01`** | `ACCEPT` | No GitHub (`33b604a`) | Papel **Operador ARISBA** (`arisba_operator`, ADR 0002): enum em migration própria (`202611270001`), `is_arisba_staff()` + `guard_appointment_update()` e policies de `profiles`/`appointments`/leitura de `receiving_events` (inclusive inativos) por "é staff" (`202611270002`); escrita de RIs segue só Gestor (`is_arisba_admin()`). Roteamento `/admin` para os dois papéis (`src/domain/roles.ts`), `AdminService` com papel (Operador sem RIs, sem CSV e sem cancelar Agendamento) e interface escondendo as ações do Gestor. Travas estáticas: policies efetivas após `drop policy`, enum com `ADD VALUE`, lista fechada de 4 `SECURITY DEFINER`. Decisões da ARISBA (27/11/2026): **só a gerente cancela** Agendamento (barrado no trigger `guard_appointment_update`); CSV travado **só na interface**. |
| **`D10`** | `ACCEPT` | No GitHub | Painel Operacional (`/admin`, só online, dados só em memória — fora de `SHELL_PAGES` e do IndexedDB): CRUD de RIs (criar/editar/desativar/reativar, sem apagar; data passada recusada; confirmação ao mudar data com agendados), agendamentos com filtros combináveis, totais por categoria sem cancelados, carga por RI, check-in com ajuste de volumes, desfazer e cancelar (UPDATE filtra pelo status esperado + `.select()`: 0 linhas = erro explícito), paginação `range()` até página vazia, CSV UTF-8 com BOM (`;`, CRLF, RFC 4180, anti *formula injection*). Seletor com pesquisa dos **417 municípios da Bahia** (IBGE, estático) e **CEP opcional via ViaCEP** no RI (máscara, preenche município + endereço, sem cookies/referrer, não gravado). Revisão independente: 1 achado importante (Esc aninhado) + 12 menores, todos corrigidos. |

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
   - **Nunca** colocar HTML com dados privados (PII) no Cache Storage do Service Worker. Páginas autenticadas offline (`/prazos`, `/agenda`, e no `D08` `/comprovantes`) servem apenas casca sem PII; dados do produtor ficam no **IndexedDB** e são limpos no logout.
   - O app registra `/sw.js?build=<id>` (`next.config.ts` + `pwa-register.tsx`) isolando `SHELL_CACHE` por build (`arisba-shell-v3-<BUILD_ID>`), recriando respostas com `cleanResponse` no Safari, servindo `/brand/*` e `/icons/*` em `cacheFirst`, ignorando requisições RSC (`?_rsc=`), métodos não-GET e outras origens (Supabase).
   - `openOfflineDb()` em `db.ts` tolera `VersionError` abrindo a versão existente caso uma aba antiga rode contra schema mais novo; toda nova store deve entrar em `OFFLINE_STORES` para limpeza no logout.
   - `<BrandLogo />` mantém `unoptimized` para carregar `/brand/arisba-logo.png` diretamente do cache do SW sem depender de `/_next/image` online.
   - Diálogos de confirmação usam `useConfirmDialog()` (`src/components/confirm-dialog.tsx`) em vez de `window.confirm`.
   - Ícones PNG permanecem RGB opacos (iOS pinta transparência de preto).
   - Toda barra fixa/banner respeita `env(safe-area-inset-*)` e alvos de toque `>= 48px`.
6. **Web Push e Segredos (`D09`):**
   - `VAPID_PRIVATE_KEY`, `CRON_SECRET` e chave de serviço existem **só** nos segredos da Edge Function / Vault / `.env.local`. O cliente lê apenas `NEXT_PUBLIC_VAPID_PUBLIC_KEY`.
   - `.env.example` só documenta nomes: `src/lib/env-example.test.ts` falha com qualquer `*_KEY`/`*_SECRET`/`*_URL`/`*_TOKEN`/`*_PASSWORD` preenchida, duplicata ou trecho com cara de chave.
   - Inscrição de push é gravada **só** pela RPC `upsert_push_subscription` (única `SECURITY DEFINER` além de `handle_new_user`, `is_arisba_admin` e `is_arisba_staff` — lista fechada no teste de schema).
   - Lógica da Edge Function fica em `supabase/functions/_shared/*.ts` (imports com `.ts`, testada no `npm test`); `send-deadline-alerts/index.ts` só tem `Deno.serve` e fica fora do `tsc`. Regras de prazo espelhadas em `_shared/deadline-rules.ts` com teste de equivalência contra `src/domain/deadlines.ts`.
   - Endpoints de push aceitos só de FCM, Mozilla, Apple e WNS (allowlist).
7. **Painel `/admin` (`D10`):**
   - Dados administrativos e PII de terceiros ficam **só em memória** (nunca IndexedDB/Cache Storage); `/admin` fora de `SHELL_PAGES`.
   - Embeds de `appointments → profiles` sempre nomeiam a FK (`profiles!appointments_user_id_fkey`) — há duas FKs (PGRST201). `profiles` não tem e-mail.
   - Patch de agendamento só com `status`/`vol_*`/`notes`; carimbo de check-in é do trigger `guard_appointment_update`.
   - Única chamada externa nova: ViaCEP (opcional, só no formulário de RI).
   - **Exportação é planilha Excel (.xlsx), não mais CSV (27/11/2026):** o CSV com `;` caía todo na coluna A em Excel com configuração regional dos EUA. `src/lib/admin/xlsx.ts` gera o pacote sem dependências (zip "stored" + CRC32 + SpreadsheetML): cabeçalho em negrito fixo, filtro, largura de coluna, números como número e datas como data (`dd/mm/aaaa`, check-in em `dd/mm/aaaa hh:mm` no horário da Bahia). Textos vão como `inlineStr` (nunca viram fórmula). Colunas em `src/lib/admin/appointments-export.ts`. Conferido abrindo no Excel (via COM).
8. **Papéis da ARISBA (Fase 2 · ticket 01, ADR 0002):**
   - `arisba_admin` = **Gestor ARISBA**; `arisba_operator` = **Operador ARISBA**. No banco: `is_arisba_staff()` (Gestor ou Operador) para leitura de `profiles`, leitura de todos os RIs (inclusive inativos), leitura/UPDATE de `appointments` e o trigger `guard_appointment_update`; `is_arisba_admin()` (só Gestor) para INSERT/UPDATE/DELETE de `receiving_events`.
   - `ALTER TYPE ... ADD VALUE` fica sozinho em `202611270001_add_arisba_operator_role.sql` (o valor novo não pode ser usado na mesma transação); funções e policies em `202611270002_arisba_staff_policies.sql`.
   - **Só o Gestor cancela Agendamento** (ou mexe em Agendamento cancelado): `guard_appointment_update` levanta `42501` para o Operador, mesmo com a policy de UPDATE sendo "é staff".
   - O `/admin` esconde do Operador criar/editar/desativar/reativar RI, cancelar Agendamento e a exportação da planilha (`staffPermissions` em `src/domain/roles.ts`, permissão `exportSpreadsheet`). A planilha é gerada no navegador a partir de dados que o Operador também lê: a trava é só de interface, por decisão da ARISBA (27/11/2026).
   - Contas da equipe pulam o `/onboarding`: o SQL que troca o papel **sempre** define `name` (sai no "Recebido por").
10. **Comprovante de Devolução (Fase 2 · tickets 03 e 04):**
   - Check-in e desfazer **só** pelas RPCs `check_in_appointment`/`undo_check_in` (SECURITY DEFINER, só staff); o trigger recusa entrar/sair de `checked_in` por UPDATE. `return_receipts` sem INSERT/UPDATE para a API.
   - Comprovante guarda cópia do Produtor, local, quem recebeu e linhas no momento da emissão; nunca é apagado (desfazer = cancelado, com quem e quando). No máximo 1 válido por Agendamento.
   - Linhas validadas duas vezes: `src/domain/receiving-groups.ts` e `validate_receipt_items` (mantenha as duas iguais). Unidade Fixa copiada no SQL deve bater com `FIXED_UNIT` (teste estático).
   - Laváveis contaminadas **sem volume** até a gerente confirmar as colunas sem título do Talão.
   - **Kg em todos os grupos** (coluna "Kg" do Talão): laváveis em unidades **ou** kg; não laváveis só kg (`202611270005_receipt_items_kg.sql`).
   - O Comprovante **precisa** de alternativa em PDF (decisão do usuário, 27/11/2026): "Salvar em PDF / Imprimir" pela impressão do navegador, sem biblioteca nova (ticket 05: `return-receipt-document.tsx` + `@media print` em `globals.css`, portal no `<body>` com a classe `printing-receipt`).
   - **Assinaturas com o dedo** (decisão da gerente): "Recebido por" (funcionário da ARISBA, cada um com a própria conta) e "Devolvido por" (Produtor ou Portador), no Check-in; ticket 08, antes do 06.
   - **SIP do Sistema Campo Limpo (inpEV):** a gerente lança cada Comprovante no SIP, que gera a nota oficial com QR próprio; **sem integração** no app. A fiscalização aceita a nota do SIP **ou** o Comprovante da ARISBA, então o ticket 06 (QR + `/verificar`) continua.
   - **Verificação pública** (`/verificar/<código>`): única rota de dados sem login; a RPC `verify_return_receipt` é a **única** função aberta a `anon` (teste de schema trava a lista). Nunca devolve CPF/CNPJ, nome completo, telefone, Portador, assinaturas ou o código.
   - Via do Produtor offline: IndexedDB `v5`, store `return_receipts` (cópia da linha com `items` conferidos pelo schema do domínio, inclusive CPF/CNPJ e Código de Verificação do próprio Produtor — ver exceção no item 9); limpa no logout via `OFFLINE_STORES`.
   - **QR aponta sempre para a produção:** `NEXT_PUBLIC_APP_ORIGIN` é definido no build (`next.config.ts`): `NEXT_PUBLIC_SITE_URL` (domínio próprio, quando houver) → `VERCEL_PROJECT_PRODUCTION_URL` → endereço aberto. Ao trocar de domínio, preencher `NEXT_PUBLIC_SITE_URL` na Vercel.
   - Assinatura validada igual no app e no banco (`signatureProblem` e `is_valid_signature`): formato, até 20.000 caracteres, pontos dentro de 600×200 e extensão mínima 20.
9. **CPF/CNPJ do Produtor (Fase 2 · ticket 02, D-14):**
   - `profiles.cpf_cnpj` só dígitos (11 ou 14, check `profiles_cpf_cnpj_format`); dígitos verificadores conferidos no app (`src/domain/cpf-cnpj.ts`), nunca só no cliente para a regra de agendar: `appointments_insert_own` exige CPF/CNPJ no perfil (só INSERT; Agendamentos antigos continuam válidos).
   - Onboarding **não** pede CPF/CNPJ; pedido no primeiro Agendamento e editável em **Meus dados** (`/perfil`, só online).
   - A **agenda** não guarda o número do CPF/CNPJ no IndexedDB: só a meta `profile_has_cpf_cnpj` (booleano). **Exceção decidida (27/11/2026):** a via do Produtor do Comprovante de Devolução (store `return_receipts`) traz o CPF/CNPJ do **próprio** Produtor, porque ele faz parte do documento que precisa abrir sem internet para a fiscalização; é apagada no logout como o resto.
   - Nunca aparece em `/verificar` (ticket 06).

---

## 5. Pendências Rastreadas & Tech Debt

### Checklist de Pré-produção / Validação Manual
- [x] **Assinaturas e verificação (tickets 08 e 06) no Supabase real:** `202611270006` e `202611270007` aplicadas em 27/11/2026 (uma execução, conferida por hash) e código publicado em seguida (`09827a0`, Ready na Vercel). Conferido: colunas de assinatura, só a RPC de 7 parâmetros, assinatura fora do quadro/toque recusada, `verify_return_receipt` aberta a anon com só os campos permitidos, `/admin` e `/verificar` em produção. **Ainda falta (manual):** um Check-in real com as duas assinaturas num tablet/celular e ler o QR com a câmera de outro celular. Nota: aplicar (a RPC de Check-in muda de 5 para 7 parâmetros: app novo com banco velho, ou o contrário, quebra o Check-in). Depois: fazer um Check-in com as duas assinaturas, abrir o Comprovante na Carteira e ler o QR com a câmera de outro celular; conferir com a chave anon que `/verificar` não mostra CPF/CNPJ, nome, telefone nem Portador.
- [x] **Kg em todos os grupos no Supabase real:** `202611270005_receipt_items_kg.sql` aplicada em 27/11/2026 e conferida (aceita kg nas laváveis; validação segue sem EXECUTE para a API).
- [ ] **Comprovante (Fase 2 · tickets 03 e 04) no Supabase real:** `202611270004_return_receipts.sql` aplicada em 27/11/2026 e conferida. Falta conferir com duas abas/aparelhos: **dois Check-ins simultâneos do mesmo Agendamento geram um só Comprovante** (o segundo recebe "já teve Check-in por… em…"); Produtor não lê Comprovante alheio nem chama a RPC.
- [ ] **Talão:** confirmar com a gerente se as colunas sem título de "Laváveis contaminadas" são volume (se forem, migration + domínio novos antes do primeiro Comprovante real).
- [x] **CPF/CNPJ (Fase 2 · ticket 02) no Supabase real:** `202611270003_profile_cpf_cnpj.sql` aplicada em 27/11/2026 (SQL Editor) e conferida. O único perfil de Produtor existente ainda está sem CPF/CNPJ: o próximo Agendamento dele pede o campo.
- [ ] **Papel Operador ARISBA (Fase 2 · ticket 01) no Supabase real:**
  1. ~~Aplicar~~ **Feito em 27/11/2026.** Aplicar, **nesta ordem e em execuções separadas**, `202611270001_add_arisba_operator_role.sql` e depois `202611270002_arisba_staff_policies.sql` (no SQL Editor, rodar o primeiro arquivo sozinho; colar os dois juntos falha com *unsafe use of new enum value*).
  2. O encarregado cria a conta pelo cadastro normal do app. Depois, no SQL Editor (roda como `postgres`, então a guarda de papel não bloqueia):
     ```sql
     update public.profiles
        set role = 'arisba_operator',
            name = 'Nome Completo do Encarregado'  -- obrigatório: conta da equipe pula o /onboarding
      where id = (select id from auth.users where email = 'email-do-encarregado@exemplo.com')
     returning id, role, name;
     ```
     (Para a gerente seguir como Gestor, nada muda: ela continua `arisba_admin`; confira que `name` está preenchido.)
  3. Conferir que o Operador **não escreve em RIs** (simula a sessão dele numa transação desfeita):
     ```sql
     begin;
     select set_config('request.jwt.claims',
       json_build_object('sub', (select id from auth.users where email = 'email-do-encarregado@exemplo.com'), 'role', 'authenticated')::text, true);
     set local role authenticated;
     select public.is_arisba_staff() as staff, public.is_arisba_admin() as gestor;  -- esperado: true, false
     select count(*) from public.receiving_events;                                  -- vê todos, inclusive inativos
     update public.receiving_events set notes = notes returning id;                  -- esperado: 0 linhas
     update public.appointments set status = 'cancelled'
      where id = (select id from public.appointments where status = 'scheduled' limit 1);  -- esperado: ERRO Só o Gestor ARISBA pode cancelar agendamentos.
     insert into public.receiving_events (municipality, location_name, address, event_date, start_time, end_time)
     values ('Teste', 'Teste', 'Teste', current_date + 1, '08:00', '12:00');         -- esperado: ERRO new row violates row-level security policy
     rollback;
     ```
  4. No app, logado como Operador: `/admin` abre; Agendamentos de RIs e da Unidade Fixa aparecem; check-in e desfazer funcionam; não aparecem "+ Novo RI", "Editar", "Desativar/Reativar", "Cancelar agendamento" nem "Exportar planilha (Excel)". Logado como a gerente, tudo continua aparecendo.
- [ ] **`D10` com escrita no `/admin`:** criar RI → agendar como produtor → conferir carga, check-in com ajuste, desfazer, cancelar, desativar/reativar, Esc na confirmação de mudança de data (RI com agendado) e **abrir a planilha (.xlsx) no Excel**.
- [ ] **`D09` no iPhone:** push com o app instalado pela Tela de Início (Safari, iOS ≥ 16.4). Exige HTTPS público.
- [ ] **Deploy:** já publicado na Vercel (ver Estado do Git). Falta só o **domínio oficial**; quando houver, ajustar **Site URL** e **Redirect URLs** do Supabase Auth (hoje: `arisba-app.vercel.app`). Remover as Redirect URLs de teste (`192.168.1.6:3459`, `localhost:3459`, `arisba-*-app-arisbna`) quando não forem mais usadas.
- [ ] **E-mail:** configurar **SMTP próprio** no Supabase.
- [ ] **`D06` no Chrome:** nota fiscal manual e pela webcam, "Marcar como devolvida" e `/prazos` offline.
- [ ] **`D07` no Chrome:** filtro de RIs, agendamento em RI e Unidade Fixa, cancelamento e `/agenda` offline.
- [x] **`git push`** de tudo até `4cf9a1f` (27/11/2026).

### Tech Debt Rastreado
- **Deploy / Auth:** trocar **Site URL** e **Redirect URLs** do Supabase Auth para o domínio oficial no deploy. `/auth/callback` monta o redirect com `request.url`; atrás de proxy que reescreve o `Host` (ex.: túnel) aponta para `localhost` — não ocorre em deploy normal.
- **E-mail:** SMTP padrão do Supabase tem limite muito baixo (confirmação/Magic Link não chegaram no teste). Configurar SMTP próprio antes de produção. Contorno em teste: criar usuário no painel com "Auto Confirm User".
- **Segredos do `D09`:** os valores de produção de `VAPID_*` e `CRON_SECRET` chegaram a ficar no `.env.example` (nunca commitados) e foram lidos pela review externa. Usuário decidiu não rotacionar agora (26/11/2026).
- **Pós-MVP:** Magic Link atual usa PKCE (falha se aberto em navegador interno do app de e-mail). Migração para `token_hash` + `verifyOtp` registrada apenas para pós-MVP.

---

## 6. Roadmap

- **Próximos passos:** seguir `docs/plano-finalizacao.md` (Fases 0–4, decisões D-1 a D-9). Briefing do site separado: `docs/site-arisba-brief.md`.

- **MVP concluído (`D01`–`D10`).** Sem diffs restantes.
- Candidatos pós-MVP levantados no `D10` (não aprovados): CI no GitHub Actions (typecheck/lint/test/build); mover `scheduled_date` dos agendamentos ao mudar a data do RI; gravar CEP do RI (exige migration).
