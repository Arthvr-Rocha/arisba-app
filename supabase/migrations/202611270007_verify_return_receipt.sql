-- =============================================================================
-- Fase 2 · Ticket 06 — Verificação pública do Comprovante de Devolução (D-5)
--
-- O fiscal lê o QR do Comprovante e abre /verificar/<código> sem login. A RPC
-- pública devolve SÓ: situação (válido/cancelado), número, data, local,
-- linhas por Grupo de Recebimento, iniciais e município do Produtor.
-- Nunca: CPF/CNPJ, telefone, nome completo, Portador, assinaturas, quem
-- recebeu, Observações nem o próprio código.
-- Código inexistente responde {found: false}, sem pistas. O código tem 130
-- bits aleatórios: não dá para adivinhar outros.
-- =============================================================================

-- "José da Silva" → "J. S." (ignora de/da/do/das/dos/e). Interna: sem EXECUTE para a API.
create or replace function public.name_initials(p_name text)
returns text
language sql
immutable
set search_path = public
as $$
  select coalesce(
    string_agg(upper(left(word, 1)) || '.', ' ' order by position),
    ''
  )
  from regexp_split_to_table(btrim(coalesce(p_name, '')), '\s+') with ordinality as t(word, position)
  where word <> '' and lower(word) not in ('de', 'da', 'do', 'das', 'dos', 'e');
$$;

revoke execute on function public.name_initials(text) from public, anon, authenticated;

create or replace function public.verify_return_receipt(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  -- Aceita com ou sem traços, minúsculas e as trocas comuns ao digitar (O→0, I/L→1).
  v_clean text := regexp_replace(translate(upper(coalesce(p_code, '')), 'OIL', '011'), '[^0-9A-Z]', '', 'g');
  v_code text;
  v_result jsonb;
begin
  if char_length(v_clean) <> 26 then
    return jsonb_build_object('found', false);
  end if;
  v_code := substr(v_clean, 1, 5) || '-' || substr(v_clean, 6, 5) || '-' || substr(v_clean, 11, 5) || '-'
    || substr(v_clean, 16, 5) || '-' || substr(v_clean, 21, 6);

  select jsonb_build_object(
    'found', true,
    'status', r.status,
    'receipt_number', r.receipt_number,
    'issued_at', r.issued_at,
    'location_name', r.location_name,
    'location_municipality', r.location_municipality,
    'items', r.items,
    'producer_initials', public.name_initials(r.producer_name),
    'producer_municipality', r.producer_municipality,
    'cancelled_at', r.cancelled_at
  ) into v_result
  from public.return_receipts r
  where r.verification_code = v_code;

  if v_result is null then
    return jsonb_build_object('found', false);
  end if;
  return v_result;
end;
$$;

revoke execute on function public.verify_return_receipt(text) from public;
grant execute on function public.verify_return_receipt(text) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
