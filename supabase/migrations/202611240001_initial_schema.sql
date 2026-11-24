-- =============================================================================
-- D03 · Esquema inicial do App ARISBA (Logística Reversa Campo Limpo)
-- Tabelas, enums, índices e triggers. RLS e Storage ficam em 202611240002.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Enums
-- -----------------------------------------------------------------------------
create type public.user_role as enum ('producer', 'arisba_admin');
create type public.nfe_status as enum ('active', 'returned');
create type public.appointment_destination as enum ('receiving_event', 'fixed_unit');
create type public.appointment_status as enum ('scheduled', 'checked_in', 'cancelled');

-- -----------------------------------------------------------------------------
-- Utilitário: updated_at automático
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- profiles
-- -----------------------------------------------------------------------------
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  role          public.user_role not null default 'producer',
  name          text not null default '',
  municipality  text not null default '',
  property_name text,
  phone         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint profiles_phone_format check (phone is null or phone ~ '^[0-9]{10,11}$')
);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Anti-escalação: chamadas via API (roles anon/authenticated) não podem trocar
-- o id nem o role do perfil. Promoção a arisba_admin só via service_role ou
-- acesso administrativo ao banco (postgres).
-- SECURITY INVOKER de propósito: current_user precisa ser o papel do chamador.
create or replace function public.prevent_profile_privilege_escalation()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if new.id is distinct from old.id then
      raise exception 'Não é permitido alterar o id do perfil.' using errcode = '42501';
    end if;
    if new.role is distinct from old.role then
      raise exception 'Não é permitido alterar o papel (role) do perfil.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger profiles_guard_role
  before update on public.profiles
  for each row execute function public.prevent_profile_privilege_escalation();

-- Cria o perfil (sempre 'producer') quando um usuário se cadastra no Auth.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, role)
  values (new.id, 'producer')
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- -----------------------------------------------------------------------------
-- nfe_records (controle de prazos; vencimento = emissão + 365 dias corridos)
-- -----------------------------------------------------------------------------
create table public.nfe_records (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  emission_date date not null,
  due_date      date generated always as (emission_date + 365) stored,
  label         text,
  ch_nfe        char(44),
  photo_path    text,
  status        public.nfe_status not null default 'active',
  returned_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint nfe_records_ch_nfe_format check (ch_nfe is null or ch_nfe ~ '^[0-9]{44}$')
);

create index nfe_records_user_status_due_idx on public.nfe_records (user_id, status, due_date);

-- Evita a mesma nota duas vezes para o mesmo produtor (reenvio da fila offline).
create unique index nfe_records_user_ch_nfe_uidx
  on public.nfe_records (user_id, ch_nfe)
  where ch_nfe is not null;

create trigger nfe_records_set_updated_at
  before update on public.nfe_records
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- nfe_alert_logs (idempotência dos marcos 90/60/30/7 dias)
-- -----------------------------------------------------------------------------
create table public.nfe_alert_logs (
  id            uuid primary key default gen_random_uuid(),
  nfe_record_id uuid not null references public.nfe_records (id) on delete cascade,
  milestone     smallint not null check (milestone in (90, 60, 30, 7)),
  sent_at       timestamptz not null default now(),
  unique (nfe_record_id, milestone)
);

-- -----------------------------------------------------------------------------
-- receiving_events (calendário de Recebimentos Itinerantes)
-- -----------------------------------------------------------------------------
create table public.receiving_events (
  id            uuid primary key default gen_random_uuid(),
  municipality  text not null,
  location_name text not null,
  address       text not null,
  event_date    date not null,
  start_time    time not null,
  end_time      time not null,
  notes         text,
  is_active     boolean not null default true,
  created_by    uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint receiving_events_time_range check (end_time > start_time)
);

create index receiving_events_active_date_municipality_idx
  on public.receiving_events (is_active, event_date, municipality);

create trigger receiving_events_set_updated_at
  before update on public.receiving_events
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- appointments (agendamento por categoria de embalagem)
-- -----------------------------------------------------------------------------
create table public.appointments (
  id                     uuid primary key default gen_random_uuid(),
  user_id                uuid not null references public.profiles (id) on delete cascade,
  destination_type       public.appointment_destination not null,
  receiving_event_id     uuid references public.receiving_events (id) on delete restrict,
  scheduled_date         date not null,
  vol_lavaveis           integer not null default 0 check (vol_lavaveis >= 0),
  vol_nao_lavaveis       integer not null default 0 check (vol_nao_lavaveis >= 0),
  vol_tampas_secundarias integer not null default 0 check (vol_tampas_secundarias >= 0),
  status                 public.appointment_status not null default 'scheduled',
  checked_in_at          timestamptz,
  checked_in_by          uuid references public.profiles (id) on delete set null,
  notes                  text,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  constraint appointments_total_volume_positive
    check ((vol_lavaveis + vol_nao_lavaveis + vol_tampas_secundarias) > 0),
  constraint appointments_destination_consistency
    check (
      (destination_type = 'receiving_event' and receiving_event_id is not null)
      or (destination_type = 'fixed_unit' and receiving_event_id is null)
    )
);

create index appointments_user_date_idx on public.appointments (user_id, scheduled_date);
create index appointments_event_status_idx on public.appointments (receiving_event_id, status);

create trigger appointments_set_updated_at
  before update on public.appointments
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- receipts (carteira de comprovantes de devolução)
-- -----------------------------------------------------------------------------
create table public.receipts (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles (id) on delete cascade,
  appointment_id  uuid references public.appointments (id) on delete set null,
  delivered_at    date not null,
  storage_path    text not null,
  mime_type       text not null
    check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  file_size_bytes integer not null check (file_size_bytes > 0),
  notes           text,
  created_at      timestamptz not null default now()
);

create index receipts_user_delivered_idx on public.receipts (user_id, delivered_at desc);

-- -----------------------------------------------------------------------------
-- push_subscriptions (Web Push / VAPID)
-- -----------------------------------------------------------------------------
create table public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger push_subscriptions_set_updated_at
  before update on public.push_subscriptions
  for each row execute function public.set_updated_at();
