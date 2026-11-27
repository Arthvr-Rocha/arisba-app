-- =============================================================================
-- Fase 2 · Ticket 08 — Assinaturas com o dedo no Check-in (Talão)
--
-- - Comprovante ganha as assinaturas "Recebido por" (Operador ou Gestor ARISBA que recebeu)
--   e "Devolvido por" (Produtor ou Portador), como traço SVG compacto num
--   quadro fixo de 600x200 (só M/L com inteiros; espelha src/domain/signature.ts).
-- - Comprovantes antigos, de antes das assinaturas, ficam sem elas (null).
-- - A RPC de Check-in passa a exigir as duas e grava tudo na mesma transação.
--   A versão anterior (5 parâmetros) sai, para não haver duas assinaturas da
--   função no PostgREST.
-- =============================================================================

alter table public.return_receipts add column received_signature text, add column delivered_signature text;

alter table public.return_receipts
  add constraint return_receipts_received_signature_format
    check (received_signature is null or (char_length(received_signature) <= 20000 and received_signature ~ '^M[0-9]{1,3} [0-9]{1,3}( L[0-9]{1,3} [0-9]{1,3})*( M[0-9]{1,3} [0-9]{1,3}( L[0-9]{1,3} [0-9]{1,3})*)*$')),
  add constraint return_receipts_delivered_signature_format
    check (delivered_signature is null or (char_length(delivered_signature) <= 20000 and delivered_signature ~ '^M[0-9]{1,3} [0-9]{1,3}( L[0-9]{1,3} [0-9]{1,3})*( M[0-9]{1,3} [0-9]{1,3}( L[0-9]{1,3} [0-9]{1,3})*)*$'));

-- Mesmas regras de signatureProblem (src/domain/signature.ts): formato, tamanho,
-- pontos dentro do quadro 600x200 e extensão mínima de 20 (não aceita um toque).
-- Interna: sem EXECUTE para a API.
create or replace function public.is_valid_signature(p_path text)
returns boolean
language plpgsql
immutable
set search_path = public
as $$
declare
  v_numbers integer[];
  v_x integer;
  v_y integer;
  v_min_x integer := 600;
  v_max_x integer := 0;
  v_min_y integer := 200;
  v_max_y integer := 0;
begin
  if p_path is null or char_length(p_path) > 20000 or btrim(p_path) <> p_path
     or p_path !~ '^M[0-9]{1,3} [0-9]{1,3}( L[0-9]{1,3} [0-9]{1,3})*( M[0-9]{1,3} [0-9]{1,3}( L[0-9]{1,3} [0-9]{1,3})*)*$' then
    return false;
  end if;
  select array_agg(m[1]::integer order by ordinality) into v_numbers
    from regexp_matches(p_path, '([0-9]+)', 'g') with ordinality as t(m, ordinality);
  for i in 1 .. coalesce(array_length(v_numbers, 1), 0) / 2 loop
    v_x := v_numbers[i * 2 - 1];
    v_y := v_numbers[i * 2];
    if v_x > 600 or v_y > 200 then return false; end if;
    v_min_x := least(v_min_x, v_x);
    v_max_x := greatest(v_max_x, v_x);
    v_min_y := least(v_min_y, v_y);
    v_max_y := greatest(v_max_y, v_y);
  end loop;
  return greatest(v_max_x - v_min_x, v_max_y - v_min_y) >= 20;
end;
$$;

revoke execute on function public.is_valid_signature(text) from public, anon, authenticated;

drop function if exists public.check_in_appointment(uuid, jsonb, text, text, text);

create or replace function public.check_in_appointment(
  p_appointment_id uuid,
  p_items jsonb,
  p_received_signature text,
  p_delivered_signature text,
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

  if not public.is_valid_signature(p_received_signature) then
    raise exception 'Falta a assinatura de quem recebeu (Recebido por).' using errcode = '22023';
  end if;
  if not public.is_valid_signature(p_delivered_signature) then
    raise exception 'Falta a assinatura de quem entregou (Devolvido por).' using errcode = '22023';
  end if;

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
    items, carrier_name, carrier_document, notes, received_signature, delivered_signature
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
    v_items, v_carrier_name, v_carrier_document, v_notes, btrim(p_received_signature), btrim(p_delivered_signature)
  ) returning * into v_receipt;

  -- Roda como dono da função: o trigger guard_appointment_update não se aplica.
  update public.appointments
     set status = 'checked_in', checked_in_at = v_receipt.issued_at, checked_in_by = v_staff_id
   where id = v_appointment.id;

  return jsonb_build_object('ok', true, 'receipt', to_jsonb(v_receipt));
end;
$$;

revoke execute on function public.check_in_appointment(uuid, jsonb, text, text, text, text, text) from public, anon;
grant execute on function public.check_in_appointment(uuid, jsonb, text, text, text, text, text) to authenticated, service_role;

notify pgrst, 'reload schema';
