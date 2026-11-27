# 01: Papel Operador ARISBA

**What to build:** o encarregado entra no `/admin` com a própria conta de Operador ARISBA, vê todos os Agendamentos (Unidade Fixa e RIs) e faz/desfaz Check-in como hoje. Não vê nem consegue (nem pelo banco) criar, editar, desativar ou reativar RIs, nem exportar o CSV. A gerente (Gestor ARISBA, `arisba_admin`) continua com tudo. Spec: `../spec.md` (Papéis); ADR 0002.

**Blocked by:** None (can start immediately)

**Status:** done (ACCEPT em 27/11/2026)

- [x] Valor `arisba_operator` no enum de papéis; funções de banco "é staff" (Gestor ou Operador) e "é Gestor", security definer com `search_path` fixo.
- [x] Políticas: Agendamentos (leitura/Check-in) e leitura dos dados do Produtor usam "é staff"; escrita de RIs usa "é Gestor".
- [x] A guarda que impede o Produtor de trocar o próprio papel cobre o valor novo.
- [x] Roteamento de `/admin` aceita os dois papéis; Produtor continua barrado.
- [x] Interface esconde do Operador criar/editar/desativar RI e exportar CSV.
- [x] Testes: serviço do admin (Operador sem ações do Gestor), roteamento por papel, leitura estática da migration.
- [x] Passo manual registrado no handoff: SQL que troca o papel do encarregado; conferir no Supabase que o Operador não escreve em RIs.
- [x] typecheck, lint e test passando.

## Comments

**27/11/2026 — ACCEPT.** Implementado em `202611270001_add_arisba_operator_role.sql` (só o `ADD VALUE`: o valor novo não pode ser usado na mesma transação) e `202611270002_arisba_staff_policies.sql` (`is_arisba_staff()`, trigger `guard_appointment_update()` e policies por "é staff"; escrita de RIs segue `is_arisba_admin()`). typecheck, lint, test (672) e build com e sem `.env.local` passando.

Pendente (manual, no `ORCHESTRATOR_HANDOFF.md` §5): aplicar as duas migrations no Supabase real em execuções separadas, trocar o papel do encarregado (com `name`) e conferir que o Operador não escreve em RIs.

Em aberto para decisão: o Operador ainda pode cancelar Agendamento (policy de UPDATE é "é staff"); a trava do CSV é só de interface (o CSV é montado no navegador com dados que o Operador também lê).

**27/11/2026 — Decisões da ARISBA.** (1) Só a gerente cancela Agendamento: `guard_appointment_update` (em `202611270002`, ainda não aplicada, alterada no lugar) levanta `42501` quando o Operador cancela ou mexe em Agendamento cancelado; `AdminService.cancelAppointment` recusa antes do servidor e o botão some para o Operador. (2) CSV: basta esconder o botão; a trava fica só na interface.
