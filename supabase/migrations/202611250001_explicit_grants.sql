-- =============================================================================
-- Correção do D03 · Privilégios explícitos de tabela
-- Projetos Supabase novos não concedem privilégios automáticos às roles da API
-- em tabelas criadas por SQL. Sem estes GRANTs, o RLS nem chega a ser avaliado:
-- toda consulta falha com "permission denied" (42501).
-- Princípio: o mínimo que cada policy precisa. anon não recebe nada.
-- Toda tabela nova em migrations futuras deve declarar seus GRANTs aqui ou na
-- própria migration.
-- =============================================================================

revoke all on table
  public.profiles,
  public.nfe_records,
  public.nfe_alert_logs,
  public.receiving_events,
  public.appointments,
  public.receipts,
  public.push_subscriptions
from anon, authenticated;

-- profiles: lê o próprio (admin lê todos); atualiza só os campos do onboarding.
-- `role` e `id` ficam fora do GRANT (defesa extra além do trigger anti-escalação).
grant select on table public.profiles to authenticated;
grant update (name, municipality, property_name, phone) on table public.profiles to authenticated;

-- nfe_records: CRUD do dono (upsert do sync = insert + update).
grant select, insert, update, delete on table public.nfe_records to authenticated;

-- nfe_alert_logs: somente leitura (escrita só via service_role).
grant select on table public.nfe_alert_logs to authenticated;

-- receiving_events: leitura para autenticados; escrita filtrada pelo RLS (admin).
grant select, insert, update, delete on table public.receiving_events to authenticated;

-- appointments: sem DELETE pela API (cancelamento é UPDATE).
grant select, insert, update on table public.appointments to authenticated;

-- receipts e push_subscriptions: CRUD do dono.
grant select, insert, update, delete on table public.receipts to authenticated;
grant select, insert, update, delete on table public.push_subscriptions to authenticated;

-- service_role (Edge Functions/servidor): acesso total; ignora RLS por design.
grant all on table
  public.profiles,
  public.nfe_records,
  public.nfe_alert_logs,
  public.receiving_events,
  public.appointments,
  public.receipts,
  public.push_subscriptions
to service_role;

-- Recarrega o cache do PostgREST para os novos privilégios valerem na hora.
notify pgrst, 'reload schema';
