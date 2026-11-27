-- =============================================================================
-- Fase 2 · Tickets 03 e 04 — Comprovante de Devolução (D-3, D-12, D-15, ADR 0001)
--
-- - Tabela return_receipts: o Comprovante emitido no Check-in, com os dados
--   copiados no momento da emissão (Produtor, local, quem recebeu), as linhas
--   por Grupo de Recebimento, Portador e Observações. Nunca é apagado:
--   desfazer o Check-in o marca como cancelado (quem e quando).
-- - No máximo 1 Comprovante VÁLIDO por Agendamento (índice único parcial).
-- - Número ARISBA-AAAA-NNNNNN: sequência por ano (horário da Bahia), sem
--   repetir, sob trava transacional. Código de Verificação: 130 bits
--   aleatórios em base32 Crockford, sem relação com o número.
-- - Ninguém insere ou altera direto: só as RPCs check_in_appointment e
--   undo_check_in (SECURITY DEFINER, só staff). Produtor lê os próprios
--   Comprovantes; staff lê todos.
-- - Check-in e desfazer pelo UPDATE direto passam a ser recusados (trigger):
--   a previsão do Agendamento (vol_*) não é mais sobrescrita no Check-in.
-- =============================================================================

create type public.return_receipt_status as enum ('valid', 'cancelled');

create table public.return_receipts (
  id                    uuid primary key default gen_random_uuid(),
  appointment_id        uuid not null references public.appointments (id) on delete restrict,
  user_id               uuid not null references public.profiles (id) on delete restrict,
  receipt_year          integer not null,
  receipt_seq           integer not null,
  receipt_number        text not null unique,
  verification_code     text not null unique,
  status                public.return_receipt_status not null default 'valid',
  issued_at             timestamptz not null default now(),
  issued_by             uuid references public.profiles (id) on delete set null,
  issued_by_name        text not null,
  producer_name         text not null,
  producer_municipality text not null,
  producer_cpf_cnpj     text,
  destination_type      public.appointment_destination not null,
  location_name         text not null,
  location_municipality text not null,
  location_address      text,
  scheduled_date        date not null,
  items                 jsonb not null,
  carrier_name          text,
  carrier_document      text,
  notes                 text,
  cancelled_at          timestamptz,
  cancelled_by          uuid references public.profiles (id) on delete set null,
  cancelled_by_name     text,
  constraint return_receipts_year_seq_unique unique (receipt_year, receipt_seq),
  constraint return_receipts_number_format check (receipt_number ~ '^ARISBA-[0-9]{4}-[0-9]{6,}$'),
  constraint return_receipts_code_format check (verification_code ~ '^[0-9A-HJKMNP-TV-Z]{5}(-[0-9A-HJKMNP-TV-Z]{5}){3}-[0-9A-HJKMNP-TV-Z]{6}$'),
  constraint return_receipts_items_array check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 60),
  constraint return_receipts_carrier check (
    (carrier_name is null and carrier_document is null)
    or (carrier_name is not null and char_length(carrier_name) between 2 and 120
        and (carrier_document is null or char_length(carrier_document) between 3 and 30))
  ),
  constraint return_receipts_notes_length check (notes is null or char_length(notes) <= 500),
  constraint return_receipts_cancel_consistency check (
    (status = 'valid' and cancelled_at is null and cancelled_by is null and cancelled_by_name is null)
    or (status = 'cancelled' and cancelled_at is not null)
  )
);

create unique index return_receipts_one_valid_per_appointment
  on public.return_receipts (appointment_id) where status = 'valid';
create index return_receipts_user_idx on public.return_receipts (user_id, issued_at desc);

alter table public.return_receipts enable row level security;

create policy return_receipts_select_own on public.return_receipts
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy return_receipts_select_staff on public.return_receipts
  for select to authenticated
  using (public.is_arisba_staff());

revoke all on table public.return_receipts from anon, authenticated;
grant select on table public.return_receipts to authenticated;
grant all on table public.return_receipts to service_role;

-- -----------------------------------------------------------------------------
-- Código de Verificação: 130 bits (sha256 de dois uuid v4, que vêm do gerador
-- forte do Postgres) em base32 Crockford, agrupado 5-5-5-5-6 para leitura.
-- Interna: sem EXECUTE para a API.
-- -----------------------------------------------------------------------------
create or replace function public.generate_verification_code()
returns text
language plpgsql
volatile
set search_path = public
as $$
declare
  alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  bytes bytea := sha256(decode(
    replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''), 'hex'));
  code text := '';
  idx integer;
begin
  for i in 0..25 loop
    idx := 0;
    for b in 0..4 loop
      idx := idx * 2 + get_bit(bytes, i * 5 + b);
    end loop;
    code := code || substr(alphabet, idx + 1, 1);
    if i in (4, 9, 14, 19) then
      code := code || '-';
    end if;
  end loop;
  return code;
end;
$$;

revoke execute on function public.generate_verification_code() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Linhas do Check-in (Grupos de Recebimento do Talão), conferidas no servidor.
-- Espelha src/domain/receiving-groups.ts. Devolve as linhas normalizadas (só
-- as chaves conhecidas) ou levanta 22023 com a mensagem para o Operador.
-- Laváveis contaminadas ainda sem volume (ponto em aberto da spec).
-- Interna: sem EXECUTE para a API.
-- -----------------------------------------------------------------------------
create or replace function public.validate_receipt_items(p_items jsonb)
returns jsonb
language plpgsql
immutable
set search_path = public
as $$
declare
  item jsonb;
  grp text;
  material text;
  volume text;
  qty_text text;
  kg numeric;
  key text;
  seen text[] := '{}';
  normalized jsonb := '[]'::jsonb;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Adicione ao menos uma linha com o que chegou.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 60 then
    raise exception 'Use no máximo 60 linhas.' using errcode = '22023';
  end if;

  for item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(item) <> 'object' then
      raise exception 'Linha inválida no Check-in.' using errcode = '22023';
    end if;
    grp := item ->> 'group';
    material := item ->> 'material';

    if grp = 'lavavel_nao_contaminada' then
      volume := item ->> 'volume';
      if material not in ('pead', 'coex', 'metal', 'tampas')
         or volume is null or volume not in ('0.3', '0.5', '1', '5', '6', '10', '20', '30', '50') then
        raise exception 'Linha inválida em laváveis não contaminadas.' using errcode = '22023';
      end if;
    elsif grp = 'lavavel_contaminada' then
      volume := null;
      if material is null or material not in ('pead', 'coex', 'metal') then
        raise exception 'Linha inválida em laváveis contaminadas.' using errcode = '22023';
      end if;
    elsif grp = 'nao_lavavel_contaminada' then
      volume := null;
      if material is null or material not in ('plastico_flexivel', 'papelao', 'tratamento_sementes') then
        raise exception 'Linha inválida em não laváveis contaminadas.' using errcode = '22023';
      end if;
    else
      raise exception 'Grupo de Recebimento inválido.' using errcode = '22023';
    end if;

    key := grp || '|' || material || '|' || coalesce(volume, '');
    if key = any(seen) then
      raise exception 'A mesma combinação aparece duas vezes. Some na mesma linha.' using errcode = '22023';
    end if;
    seen := seen || key;

    if grp = 'nao_lavavel_contaminada' then
      if jsonb_typeof(item -> 'kg') <> 'number' then
        raise exception 'Informe o peso em kg.' using errcode = '22023';
      end if;
      kg := (item ->> 'kg')::numeric;
      if kg <= 0 or kg > 99999.99 or kg <> round(kg, 2) then
        raise exception 'Peso em kg maior que zero, com até 2 casas.' using errcode = '22023';
      end if;
      normalized := normalized || jsonb_build_array(jsonb_build_object('group', grp, 'material', material, 'kg', kg));
    else
      qty_text := item ->> 'quantity';
      if jsonb_typeof(item -> 'quantity') <> 'number' or qty_text !~ '^[0-9]{1,5}$' or qty_text::integer < 1 then
        raise exception 'Quantidade inteira de 1 a 99.999.' using errcode = '22023';
      end if;
      if grp = 'lavavel_nao_contaminada' then
        normalized := normalized || jsonb_build_array(jsonb_build_object(
          'group', grp, 'material', material, 'volume', volume, 'quantity', qty_text::integer));
      else
        normalized := normalized || jsonb_build_array(jsonb_build_object(
          'group', grp, 'material', material, 'quantity', qty_text::integer));
      end if;
    end if;
  end loop;

  return normalized;
end;
$$;

revoke execute on function public.validate_receipt_items(jsonb) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- RPC de Check-in: emite o Comprovante e marca o Agendamento, tudo ou nada.
-- Devolve jsonb: {ok: true, receipt} ou {ok: false, reason, ...}. Conflito
-- (outro aparelho já fez o Check-in) devolve quem fez e quando, sem gravar.
-- -----------------------------------------------------------------------------
create or replace function public.check_in_appointment(
  p_appointment_id uuid,
  p_items jsonb,
  p_carrier_name text default null,
  p_carrier_document text default null,
  p_notes text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_staff_id uuid := (select auth.uid());
  v_staff_name text;
  v_appointment public.appointments%rowtype;
  v_producer public.profiles%rowtype;
  v_event public.receiving_events%rowtype;
  v_items jsonb;
  v_carrier_name text := nullif(btrim(coalesce(p_carrier_name, '')), '');
  v_carrier_document text := nullif(btrim(coalesce(p_carrier_document, '')), '');
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_year integer;
  v_seq integer;
  v_receipt public.return_receipts%rowtype;
  v_prev_name text;
begin
  if v_staff_id is null or not public.is_arisba_staff() then
    raise exception 'Só a equipe ARISBA faz Check-in.' using errcode = '42501';
  end if;

  select * into v_appointment from public.appointments where id = p_appointment_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  if v_appointment.status = 'checked_in' then
    select coalesce(
      (select r.issued_by_name from public.return_receipts r where r.appointment_id = v_appointment.id and r.status = 'valid'),
      (select nullif(btrim(p.name), '') from public.profiles p where p.id = v_appointment.checked_in_by),
      'outro aparelho'
    ) into v_prev_name;
    return jsonb_build_object('ok', false, 'reason', 'already_checked_in',
      'checked_in_by_name', v_prev_name, 'checked_in_at', v_appointment.checked_in_at);
  end if;
  if v_appointment.status <> 'scheduled' then
    return jsonb_build_object('ok', false, 'reason', 'not_scheduled', 'status', v_appointment.status);
  end if;

  v_items := public.validate_receipt_items(p_items);

  if v_carrier_name is null and v_carrier_document is not null then
    raise exception 'Informe o nome de quem entregou.' using errcode = '22023';
  end if;
  if v_carrier_name is not null and char_length(v_carrier_name) not between 2 and 120 then
    raise exception 'Nome de quem entregou: de 2 a 120 caracteres.' using errcode = '22023';
  end if;
  if v_carrier_document is not null and char_length(v_carrier_document) not between 3 and 30 then
    raise exception 'CPF/RG de quem entregou: de 3 a 30 caracteres.' using errcode = '22023';
  end if;
  if v_notes is not null and char_length(v_notes) > 500 then
    raise exception 'Observações: no máximo 500 caracteres.' using errcode = '22023';
  end if;

  select nullif(btrim(name), '') into v_staff_name from public.profiles where id = v_staff_id;
  select * into v_producer from public.profiles where id = v_appointment.user_id;

  -- Número: sequência por ano (horário da Bahia), serializada nesta transação.
  perform pg_advisory_xact_lock(hashtext('public.return_receipts.receipt_number'));
  v_year := extract(year from (now() at time zone 'America/Bahia'))::integer;
  select coalesce(max(receipt_seq), 0) + 1 into v_seq from public.return_receipts where receipt_year = v_year;

  if v_appointment.destination_type = 'receiving_event' then
    select * into v_event from public.receiving_events where id = v_appointment.receiving_event_id;
  end if;

  insert into public.return_receipts (
    appointment_id, user_id, receipt_year, receipt_seq, receipt_number, verification_code,
    issued_by, issued_by_name, producer_name, producer_municipality, producer_cpf_cnpj,
    destination_type, location_name, location_municipality, location_address, scheduled_date,
    items, carrier_name, carrier_document, notes
  ) values (
    v_appointment.id, v_appointment.user_id, v_year, v_seq,
    'ARISBA-' || v_year || '-' || lpad(v_seq::text, 6, '0'),
    public.generate_verification_code(),
    v_staff_id, coalesce(v_staff_name, 'Equipe ARISBA'),
    coalesce(nullif(btrim(v_producer.name), ''), 'Produtor'),
    coalesce(nullif(btrim(v_producer.municipality), ''), '—'),
    v_producer.cpf_cnpj,
    v_appointment.destination_type,
    -- Unidade Fixa: mesmos dados de src/lib/agenda/fixed-unit.ts (FIXED_UNIT).
    case when v_appointment.destination_type = 'fixed_unit'
      then 'Unidade de Recebimento de Embalagens Vazias' else coalesce(v_event.location_name, 'RI') end,
    case when v_appointment.destination_type = 'fixed_unit'
      then 'Ilhéus-BA' else coalesce(v_event.municipality, '—') end,
    case when v_appointment.destination_type = 'fixed_unit'
      then 'Rodovia Ilhéus/Itabuna, km 22, Bairro Salobrinho — CEP 45663-000' else v_event.address end,
    v_appointment.scheduled_date,
    v_items, v_carrier_name, v_carrier_document, v_notes
  ) returning * into v_receipt;

  -- Roda como dono da função: o trigger guard_appointment_update não se aplica.
  update public.appointments
     set status = 'checked_in', checked_in_at = v_receipt.issued_at, checked_in_by = v_staff_id
   where id = v_appointment.id;

  return jsonb_build_object('ok', true, 'receipt', to_jsonb(v_receipt));
end;
$$;

revoke execute on function public.check_in_appointment(uuid, jsonb, text, text, text) from public, anon;
grant execute on function public.check_in_appointment(uuid, jsonb, text, text, text) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- RPC de Desfazer Check-in: cancela o Comprovante válido (quem e quando, sem
-- apagar) e volta o Agendamento para agendado. Check-in antigo, de antes do
-- Comprovante, só volta o Agendamento.
-- -----------------------------------------------------------------------------
create or replace function public.undo_check_in(p_appointment_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_staff_id uuid := (select auth.uid());
  v_staff_name text;
  v_appointment public.appointments%rowtype;
  v_receipt public.return_receipts%rowtype;
begin
  if v_staff_id is null or not public.is_arisba_staff() then
    raise exception 'Só a equipe ARISBA desfaz Check-in.' using errcode = '42501';
  end if;

  select * into v_appointment from public.appointments where id = p_appointment_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if v_appointment.status <> 'checked_in' then
    return jsonb_build_object('ok', false, 'reason', 'not_checked_in', 'status', v_appointment.status);
  end if;

  select nullif(btrim(name), '') into v_staff_name from public.profiles where id = v_staff_id;

  update public.return_receipts
     set status = 'cancelled', cancelled_at = now(), cancelled_by = v_staff_id,
         cancelled_by_name = coalesce(v_staff_name, 'Equipe ARISBA')
   where appointment_id = v_appointment.id and status = 'valid'
  returning * into v_receipt;

  update public.appointments
     set status = 'scheduled', checked_in_at = null, checked_in_by = null
   where id = v_appointment.id;

  return jsonb_build_object('ok', true, 'cancelled_receipt_number', v_receipt.receipt_number);
end;
$$;

revoke execute on function public.undo_check_in(uuid) from public, anon;
grant execute on function public.undo_check_in(uuid) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Guarda de atualização em appointments: Check-in e desfazer só pelas RPCs.
-- Mesmo corpo da versão de 202611270002, mais a trava de entrada/saída de
-- 'checked_in' para staff (as RPCs rodam como dono e não passam por aqui).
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
    if (new.status = 'checked_in') is distinct from (old.status = 'checked_in') then
      raise exception 'Check-in e desfazer só pelo painel (emitem e cancelam o Comprovante).' using errcode = '42501';
    end if;
    new.checked_in_at := old.checked_in_at;
    new.checked_in_by := old.checked_in_by;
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

notify pgrst, 'reload schema';
