-- =============================================================================
-- Fase 2 · Ticket 02 — CPF/CNPJ do Produtor (D-14)
--
-- - Coluna opcional no perfil: só dígitos, 11 (CPF) ou 14 (CNPJ). Os dígitos
--   verificadores são conferidos no app (offline); o banco garante o formato.
-- - O Produtor edita o próprio CPF/CNPJ (GRANT de coluna, como os campos do
--   onboarding). A guarda de papel (prevent_profile_privilege_escalation) segue valendo.
-- - Agendamento NOVO exige CPF/CNPJ no perfil do Produtor (policy de INSERT).
--   Agendamentos já existentes sem CPF/CNPJ continuam válidos: a regra só
--   olha para o INSERT.
-- =============================================================================

alter table public.profiles
  add column cpf_cnpj text,
  add constraint profiles_cpf_cnpj_format check (cpf_cnpj is null or cpf_cnpj ~ '^([0-9]{11}|[0-9]{14})$');

grant update (cpf_cnpj) on table public.profiles to authenticated;

-- Mesma policy do D03 + exigência de CPF/CNPJ no perfil de quem agenda.
drop policy if exists appointments_insert_own on public.appointments;

create policy appointments_insert_own on public.appointments
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'scheduled'
    and checked_in_at is null
    and checked_in_by is null
    and exists (
      select 1
      from public.profiles p
      where p.id = (select auth.uid())
        and p.cpf_cnpj is not null
    )
    and (
      destination_type = 'fixed_unit'
      or exists (
        select 1
        from public.receiving_events e
        where e.id = appointments.receiving_event_id
          and e.is_active
          and e.event_date = appointments.scheduled_date
      )
    )
  );

notify pgrst, 'reload schema';
