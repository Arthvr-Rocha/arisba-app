-- =============================================================================
-- D03 · Row Level Security (producer vs arisba_admin) e Storage
-- Convenção: (select auth.uid()) em vez de auth.uid() para o planner avaliar
-- uma única vez por consulta (recomendação de performance do Supabase).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Helper de perfil
-- SECURITY DEFINER: lê profiles sem passar pelo RLS (evita recursão infinita
-- quando usado dentro das próprias policies de profiles).
-- -----------------------------------------------------------------------------
create or replace function public.is_arisba_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'arisba_admin'
  );
$$;

revoke execute on function public.is_arisba_admin() from public, anon;
grant execute on function public.is_arisba_admin() to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Guarda de atualização em appointments
-- - Produtor: só pode levar o próprio agendamento de 'scheduled' para
--   'cancelled', sem alterar nenhuma outra coluna (não faz check-in em si mesmo).
-- - arisba_admin: não troca o dono; check-in carimba checked_in_at/by pelo
--   servidor; sair de 'checked_in' limpa o carimbo.
-- - service_role/postgres: sem restrição (jobs e manutenção).
-- SECURITY INVOKER de propósito: current_user precisa ser o papel do chamador.
-- -----------------------------------------------------------------------------
create or replace function public.guard_appointment_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;

  if public.is_arisba_admin() then
    if new.user_id is distinct from old.user_id then
      raise exception 'Não é permitido trocar o produtor do agendamento.' using errcode = '42501';
    end if;
    if new.status = 'checked_in' then
      if old.status is distinct from 'checked_in' then
        new.checked_in_at := now();
        new.checked_in_by := (select auth.uid());
      else
        new.checked_in_at := old.checked_in_at;
        new.checked_in_by := old.checked_in_by;
      end if;
    else
      new.checked_in_at := null;
      new.checked_in_by := null;
    end if;
    return new;
  end if;

  if old.status <> 'scheduled'
     or new.status <> 'cancelled'
     or (to_jsonb(new) - 'status' - 'updated_at') is distinct from (to_jsonb(old) - 'status' - 'updated_at')
  then
    raise exception 'O produtor só pode cancelar um agendamento ainda agendado.' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Nome "appointments_guard_update" < "appointments_set_updated_at": roda antes.
create trigger appointments_guard_update
  before update on public.appointments
  for each row execute function public.guard_appointment_update();

-- -----------------------------------------------------------------------------
-- Habilita RLS em todas as tabelas de public
-- -----------------------------------------------------------------------------
alter table public.profiles           enable row level security;
alter table public.nfe_records        enable row level security;
alter table public.nfe_alert_logs     enable row level security;
alter table public.receiving_events   enable row level security;
alter table public.appointments       enable row level security;
alter table public.receipts           enable row level security;
alter table public.push_subscriptions enable row level security;

-- -----------------------------------------------------------------------------
-- profiles
-- (INSERT só pelo trigger on_auth_user_created; sem DELETE via API.)
-- -----------------------------------------------------------------------------
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

create policy profiles_select_admin on public.profiles
  for select to authenticated
  using (public.is_arisba_admin());

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- nfe_records: somente o dono
-- -----------------------------------------------------------------------------
create policy nfe_records_select_own on public.nfe_records
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy nfe_records_insert_own on public.nfe_records
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (photo_path is null or split_part(photo_path, '/', 1) = (select auth.uid())::text)
  );

create policy nfe_records_update_own on public.nfe_records
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (photo_path is null or split_part(photo_path, '/', 1) = (select auth.uid())::text)
  );

create policy nfe_records_delete_own on public.nfe_records
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- nfe_alert_logs: dono só lê; escrita exclusiva do service_role (Edge Function D09)
-- -----------------------------------------------------------------------------
create policy nfe_alert_logs_select_own on public.nfe_alert_logs
  for select to authenticated
  using (
    exists (
      select 1
      from public.nfe_records r
      where r.id = nfe_alert_logs.nfe_record_id
        and r.user_id = (select auth.uid())
    )
  );

-- -----------------------------------------------------------------------------
-- receiving_events: autenticados leem ativos; admin faz CRUD completo
-- -----------------------------------------------------------------------------
create policy receiving_events_select_active on public.receiving_events
  for select to authenticated
  using (is_active);

create policy receiving_events_select_admin on public.receiving_events
  for select to authenticated
  using (public.is_arisba_admin());

create policy receiving_events_insert_admin on public.receiving_events
  for insert to authenticated
  with check (public.is_arisba_admin());

create policy receiving_events_update_admin on public.receiving_events
  for update to authenticated
  using (public.is_arisba_admin())
  with check (public.is_arisba_admin());

create policy receiving_events_delete_admin on public.receiving_events
  for delete to authenticated
  using (public.is_arisba_admin());

-- -----------------------------------------------------------------------------
-- appointments
-- -----------------------------------------------------------------------------
create policy appointments_select_own on public.appointments
  for select to authenticated
  using (user_id = (select auth.uid()));

-- Produtor cria sempre como 'scheduled', sem carimbo de check-in, e só em RI
-- ativo cuja data coincide com a data agendada.
create policy appointments_insert_own on public.appointments
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'scheduled'
    and checked_in_at is null
    and checked_in_by is null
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

-- Produtor só cancela (detalhes reforçados pelo trigger guard_appointment_update).
create policy appointments_update_own_cancel on public.appointments
  for update to authenticated
  using (user_id = (select auth.uid()) and status = 'scheduled')
  with check (user_id = (select auth.uid()) and status = 'cancelled');

create policy appointments_select_admin on public.appointments
  for select to authenticated
  using (public.is_arisba_admin());

create policy appointments_update_admin on public.appointments
  for update to authenticated
  using (public.is_arisba_admin())
  with check (public.is_arisba_admin());

-- -----------------------------------------------------------------------------
-- receipts: somente o dono; arquivo na pasta do próprio usuário e
-- vínculo apenas com agendamento próprio.
-- -----------------------------------------------------------------------------
create policy receipts_select_own on public.receipts
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy receipts_insert_own on public.receipts
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and split_part(storage_path, '/', 1) = (select auth.uid())::text
    and (
      appointment_id is null
      or exists (
        select 1
        from public.appointments a
        where a.id = receipts.appointment_id
          and a.user_id = (select auth.uid())
      )
    )
  );

create policy receipts_update_own on public.receipts
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and split_part(storage_path, '/', 1) = (select auth.uid())::text
    and (
      appointment_id is null
      or exists (
        select 1
        from public.appointments a
        where a.id = receipts.appointment_id
          and a.user_id = (select auth.uid())
      )
    )
  );

create policy receipts_delete_own on public.receipts
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- push_subscriptions: somente o dono
-- -----------------------------------------------------------------------------
create policy push_subscriptions_select_own on public.push_subscriptions
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy push_subscriptions_insert_own on public.push_subscriptions
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy push_subscriptions_update_own on public.push_subscriptions
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy push_subscriptions_delete_own on public.push_subscriptions
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- =============================================================================
-- Storage: buckets privados + isolamento por pasta <auth.uid()>/...
-- =============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('receipts', 'receipts', false, 10485760,
    array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  ('nfe-photos', 'nfe-photos', false, 5242880,
    array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy storage_own_folder_select on storage.objects
  for select to authenticated
  using (
    bucket_id in ('receipts', 'nfe-photos')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy storage_own_folder_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id in ('receipts', 'nfe-photos')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy storage_own_folder_update on storage.objects
  for update to authenticated
  using (
    bucket_id in ('receipts', 'nfe-photos')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id in ('receipts', 'nfe-photos')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy storage_own_folder_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id in ('receipts', 'nfe-photos')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
