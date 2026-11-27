-- =============================================================================
-- Fase 2 · Ticket 01 — Papel Operador ARISBA (ADR 0002), parte 2 de 2
--
-- Duas checagens de papel no banco:
--   - is_arisba_admin() = "é Gestor" (já existia; segue só 'arisba_admin');
--   - is_arisba_staff() = "é staff"  (Gestor ou Operador).
--
-- Staff (Gestor ou Operador):
--   - lê todos os perfis (nome/município do Produtor no Check-in);
--   - lê todos os RIs, inclusive inativos (Agendamentos de RI desativado não
--     podem vir com receiving_event = null no /admin);
--   - lê todos os Agendamentos e faz/desfaz Check-in (UPDATE + trigger).
-- Só Gestor:
--   - cria, edita, desativa/reativa e apaga RIs (policies de escrita de
--     receiving_events continuam em is_arisba_admin(), sem mudança aqui);
--   - cancela Agendamento (e mexe em Agendamento já cancelado): barrado no
--     trigger guard_appointment_update, já que o UPDATE é um só para staff.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Helper "é staff"
-- SECURITY DEFINER: lê profiles sem passar pelo RLS (mesmo motivo do
-- is_arisba_admin: é usado dentro das próprias policies de profiles).
-- -----------------------------------------------------------------------------
create or replace function public.is_arisba_staff()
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
      and role in ('arisba_admin', 'arisba_operator')
  );
$$;

revoke execute on function public.is_arisba_staff() from public, anon;
grant execute on function public.is_arisba_staff() to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Guarda de atualização em appointments: o ramo da ARISBA passa a valer para
-- staff. Sem isso o Operador passaria na policy de UPDATE e cairia no ramo do
-- Produtor, tomando 42501 ao fazer/desfazer Check-in.
-- Mesmo corpo da versão do D03, trocando is_arisba_admin() → is_arisba_staff()
-- e acrescentando: só o Gestor cancela ou altera Agendamento cancelado
-- (decisão da ARISBA em 27/11/2026: só a gerente cancela).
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

  if public.is_arisba_staff() then
    if new.user_id is distinct from old.user_id then
      raise exception 'Não é permitido trocar o produtor do agendamento.' using errcode = '42501';
    end if;
    if (old.status = 'cancelled' or new.status = 'cancelled') and not public.is_arisba_admin() then
      raise exception 'Só o Gestor ARISBA pode cancelar agendamentos.' using errcode = '42501';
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

-- -----------------------------------------------------------------------------
-- profiles: staff lê todos (substitui profiles_select_admin)
-- -----------------------------------------------------------------------------
drop policy if exists profiles_select_admin on public.profiles;

create policy profiles_select_staff on public.profiles
  for select to authenticated
  using (public.is_arisba_staff());

-- -----------------------------------------------------------------------------
-- receiving_events: staff lê todos, inclusive inativos (substitui
-- receiving_events_select_admin). Escrita segue só Gestor (is_arisba_admin).
-- -----------------------------------------------------------------------------
drop policy if exists receiving_events_select_admin on public.receiving_events;

create policy receiving_events_select_staff on public.receiving_events
  for select to authenticated
  using (public.is_arisba_staff());

-- -----------------------------------------------------------------------------
-- appointments: staff lê todos e faz/desfaz Check-in (substitui as policies
-- *_admin). Detalhes do UPDATE reforçados pelo trigger guard_appointment_update.
-- -----------------------------------------------------------------------------
drop policy if exists appointments_select_admin on public.appointments;
drop policy if exists appointments_update_admin on public.appointments;

create policy appointments_select_staff on public.appointments
  for select to authenticated
  using (public.is_arisba_staff());

create policy appointments_update_staff on public.appointments
  for update to authenticated
  using (public.is_arisba_staff())
  with check (public.is_arisba_staff());

-- Recarrega o cache do PostgREST (função nova e policies trocadas).
notify pgrst, 'reload schema';
