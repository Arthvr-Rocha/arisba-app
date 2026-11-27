-- =============================================================================
-- Fase 2 · Tickets 03 e 04 (ajuste) — Kg em todos os Grupos de Recebimento
--
-- O Talão tem a coluna "Kg" também nas laváveis. Cada material das laváveis
-- (não contaminadas e contaminadas) pode ser registrado em unidades OU em kg:
--   {group, material, volume, quantity}  laváveis não contaminadas, unidades;
--   {group, material, quantity}          laváveis contaminadas, unidades;
--   {group, material, kg}                qualquer grupo, em kg (até 2 casas).
-- A mesma linha não traz unidades e kg juntos. Unidades e kg do mesmo material
-- podem coexistir (combinação = grupo + material + volume ou "kg").
-- Espelha src/domain/receiving-groups.ts. Interna: sem EXECUTE para a API.
-- =============================================================================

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
  by_weight boolean;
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
    by_weight := item ? 'kg';

    if by_weight and item ? 'quantity' then
      raise exception 'Use unidades ou kg na linha, não os dois.' using errcode = '22023';
    end if;

    if grp = 'lavavel_nao_contaminada' then
      if material is null or material not in ('pead', 'coex', 'metal', 'tampas') then
        raise exception 'Linha inválida em laváveis não contaminadas.' using errcode = '22023';
      end if;
      if by_weight then
        volume := null;
      else
        volume := item ->> 'volume';
        if volume is null or volume not in ('0.3', '0.5', '1', '5', '6', '10', '20', '30', '50') then
          raise exception 'Linha inválida em laváveis não contaminadas.' using errcode = '22023';
        end if;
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
      if not by_weight then
        raise exception 'Informe o peso em kg.' using errcode = '22023';
      end if;
    else
      raise exception 'Grupo de Recebimento inválido.' using errcode = '22023';
    end if;

    key := grp || '|' || material || '|' || case when by_weight then 'kg' else coalesce(volume, 'un') end;
    if key = any(seen) then
      raise exception 'A mesma combinação aparece duas vezes. Some na mesma linha.' using errcode = '22023';
    end if;
    seen := seen || key;

    if by_weight then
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
      if jsonb_typeof(item -> 'quantity') is distinct from 'number' or qty_text !~ '^[0-9]{1,5}$' or qty_text::integer < 1 then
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
