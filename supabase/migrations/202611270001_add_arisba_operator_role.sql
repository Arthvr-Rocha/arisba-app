-- =============================================================================
-- Fase 2 · Ticket 01 — Papel Operador ARISBA (ADR 0002), parte 1 de 2
--
-- Novo valor do enum de papéis:
--   - arisba_admin    = Gestor ARISBA (tudo do Operador + RIs e CSV);
--   - arisba_operator = Operador ARISBA (Agendamentos e Check-in).
--
-- Fica sozinho neste arquivo de propósito: o Postgres não deixa usar um valor
-- novo de enum na mesma transação do ALTER TYPE ... ADD VALUE ("unsafe use of
-- new value"). Funções e policies que citam 'arisba_operator' vêm na migration
-- seguinte (202611270002), que roda numa transação própria.
--
-- A guarda prevent_profile_privilege_escalation já barra qualquer troca de role
-- por anon/authenticated (new.role is distinct from old.role), então cobre o
-- valor novo sem mudança: só SQL administrativo (postgres/service_role) promove.
-- =============================================================================

alter type public.user_role add value if not exists 'arisba_operator';
