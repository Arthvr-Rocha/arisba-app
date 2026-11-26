# CLAUDE.md — App ARISBA (Logística Reversa Campo Limpo)

## 1. Visão Geral do Projeto
Aplicativo **PWA offline-first** desenvolvido para a **ARISBA (Associação dos Revendedores de Insumos Agrícolas do Sul da Bahia)** com o objetivo de conectar produtores rurais à associação para a devolução de embalagens vazias de defensivos agrícolas (Sistema Campo Limpo).

O produto resolve dois problemas práticos no campo:
1. **Para o Produtor Rural:** evitar perda do prazo legal de devolução, facilitar o preparo correto das embalagens, localizar datas/locais de entrega e manter os comprovantes de devolução acessíveis **sem internet** em caso de fiscalização.
2. **Para a ARISBA:** divulgar o calendário de **Recebimentos Itinerantes (RIs)** e da **Unidade Fixa**, prever volume de entregas por município/data (dimensionamento de caminhão e equipe) e registrar check-ins para relatórios.

---

## 2. Regras de Domínio e Conformidade Legal
- **Prazo Legal de Devolução (Lei nº 14.785/2023):** até **1 ano (365 dias)** a partir da data de emissão da Nota Fiscal (NF-e) de compra do defensivo.
- **Guarda de Comprovantes:** o produtor deve manter o comprovante de devolução acessível por **no mínimo 1 ano** após a entrega para apresentação à fiscalização estadual (**ADAB** — Agência de Defesa Agropecuária da Bahia).
- **Semáforo de Urgência (baseado em dias restantes até `emission_date + 365 dias`):**
  - `verde`: > 60 dias
  - `amarelo`: 31 a 60 dias
  - `vermelho`: 1 a 30 dias
  - `vencido`: <= 0 dias
- **Marcos de Alerta:** 90, 60, 30 e 7 dias antes do vencimento (sem disparos duplicados no mesmo marco).
- **Fuso Horário Oficial:** todos os cálculos de data e vencimento usam estritamente `America/Bahia` (UTC-3, sem horário de verão).
- **Regra da NF-e (Offline-First):**
  - **PROIBIDO** fazer scraping ou depender de consulta online à SEFAZ-BA (quebra com CAPTCHA e falha na zona rural).
  - O scanner lê QR Code ou código de barras da DANFE, extrai a chave de 44 dígitos (`chNFe`), valida o dígito verificador via **Módulo 11** 100% offline e pré-preenche ano/mês direto da chave, pedindo confirmação do dia.
  - Sempre oferecer **fallback manual rápido** (data de emissão + identificação do lote + foto opcional).
- **Categorias de Embalagem no Agendamento:**
  - `lavaveis` (rígidas submetidas à tríplice lavagem ou lavagem sob pressão e inutilizadas/furadas no fundo)
  - `nao_lavaveis` (flexíveis, sacarias, embalagens contaminadas que não passam por lavagem)
  - `tampas_secundarias` (tampas separadas, caixas de papelão e embalagens secundárias)

---

## 3. Glossário
- **ARISBA:** Associação dos Revendedores de Insumos Agrícolas do Sul da Bahia.
- **Sistema Campo Limpo:** programa brasileiro de logística reversa de embalagens vazias de defensivos agrícolas, gerido pelo **inpEV**.
- **ADAB:** órgão estadual responsável pela fiscalização agropecuária na Bahia.
- **Unidade Fixa:** posto/central permanente de recebimento da ARISBA.
- **RI (Recebimento Itinerante):** ação temporária com data e local definidos em municípios da região para recolher embalagens mais perto do produtor.
- **Tríplice Lavagem / Lavagem sob Pressão:** procedimento obrigatório de limpeza das embalagens rígidas laváveis seguido de inutilização (perfuração do fundo).
- **chNFe:** chave de acesso numérica de 44 dígitos da Nota Fiscal Eletrônica brasileira.

---

## 4. Perfis, Escopo do MVP e Non-Goals

### Perfis
- `producer`: produtor rural. Gerencia apenas os próprios dados (perfil, NF-e, agendamentos, comprovantes).
- `arisba_admin`: equipe da ARISBA. Gerencia o calendário de RIs, consulta agendamentos e realiza check-in.

### In-Scope (MVP)
- **Onboarding mínimo:** nome, município, propriedade (opcional) e telefone (opcional).
- **Controle de prazos NF-e:** cadastro por QR Code/código de barras da DANFE ou manual, com semáforo de urgência.
- **Lembretes 90/60/30/7 dias:** alertas in-app + Web Push.
- **Calendário de RIs + Unidade Fixa:** consulta por município e **agendamento por categoria** (`lavaveis`, `nao_lavaveis`, `tampas_secundarias`).
- **Carteira offline de comprovantes:** comprovantes de devolução disponíveis sem internet.
- **Guia visual offline:** passo a passo de preparo das embalagens (tríplice lavagem, inutilização, separação).
- **Painel `/admin`:** CRUD de RIs, lista de agendamentos, check-in e exportação **CSV UTF-8 com BOM**.

### Non-Goals (fora da v1)
- Sem integração com o inpEV ou emissão fiscal.
- Sem WhatsApp API na v1.
- Sem chat, marketplace ou roteirização.
- Sem app nativo em lojas (somente PWA).

---

## 5. Stack e Estrutura de Pastas

### Stack
- **Next.js** (App Router) + **TypeScript strict** (`strict`, `noUncheckedIndexedAccess`)
- **Tailwind CSS**
- **Zod** (validação de schemas)
- **Vitest** (testes unitários)
- **Supabase** (Auth, Postgres com RLS, Storage, Edge Functions)
- **PWA** (manifest + Service Worker) + **IndexedDB** para dados offline

### Estrutura de Pastas
```
src/
  app/
    (produtor)/      # rotas do produtor rural
    (admin)/         # rotas do painel ARISBA (/admin)
  domain/            # regras de negócio puras (TS + Zod, sem React/Next/Supabase/browser)
  lib/               # integrações (Supabase client, IndexedDB, push)
  components/        # componentes de UI reutilizáveis
supabase/
  migrations/        # migrations SQL + políticas RLS
  functions/         # Edge Functions (ex.: disparo de marcos de alerta)
```

---

## 6. Restrições de Segurança e Campo (Obrigatórias)
1. **Isolamento via RLS:** toda tabela no Supabase deve ter RLS habilitado. `producer` só lê/escreve os próprios registros (`auth.uid() = user_id`), exceto leitura pública/autenticada do calendário de RIs. `arisba_admin` gerencia RIs, lê agendamentos e realiza check-in.
2. **Chaves Secretas:** nunca expor `SUPABASE_SERVICE_ROLE_KEY` ou chave privada VAPID no bundle do cliente.
3. **Resiliência Offline:** nenhuma leitura crítica do produtor (guia, prazos sincronizados, comprovantes já salvos) pode quebrar quando `navigator.onLine === false`.
4. **Simplicidade:** não adicionar dependências externas sem justificativa técnica explícita. Priorizar código legível e fácil de manter por um único desenvolvedor.

---

## 7. Protocolo de Execução (Orquestração)
Este repositório segue estritamente o ciclo controlado pelo orquestrador:
`spec → clarify → plan → implement small diff → test → review → accept/reject → update state`

### Regras para o Agente Executor
- Execute exclusivamente o diff ativo solicitado no turno atual.
- Nunca antecipe migrations, telas ou features de diffs futuros.
- Sempre rode `npm run typecheck`, `npm run lint` e `npm test` ao finalizar um diff e reporte as saídas reais.
- Pare ao concluir o diff e aguarde o veredito (`accept/reject`).

### Roadmap de Diffs Planejados
- `D01`: Bootstrap Next.js + TS strict + Tailwind + Vitest + estrutura de pastas + `.env.example`
- `D02`: Domínio puro (`src/domain`: prazos, semáforo, marcos, validador `chNFe` módulo 11, schemas Zod + testes)
- `D03`: Migrations SQL no Supabase + Storage buckets + políticas RLS
- `D04`: Auth Supabase (Email/Senha + Magic Link), middleware de rotas e onboarding mínimo
- `D05`: Casca PWA (manifest + SW), base IndexedDB, navegação mobile e Guia Visual de Preparo offline
- `D06`: Controle de Prazos + Scanner QR/barcode `chNFe` + fallback manual + fila offline
- `D07`: Calendário de RIs por município + Unidade Fixa + Agendamento por categoria
- `D08`: Carteira de Comprovantes (upload comprimido + Storage + cache binário offline)
- `D09`: Alertas in-app + Web Push (VAPID) + Edge Function de marcos 90/60/30/7d
- `D10`: Painel ARISBA (`/admin`: CRUD RIs, agendamentos, check-in e exportação CSV)
---

## Agent skills

### Issue tracker

Tickets e specs em markdown local, em `.scratch/<feature>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Os cinco papéis canônicos com os nomes padrão (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` e `docs/adr/` na raiz. See `docs/agents/domain.md`.
