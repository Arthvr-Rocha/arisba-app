-- =============================================================================
-- D09 — Inscrição de Web Push em celular compartilhado
--
-- push_subscriptions.endpoint é UNIQUE global e o RLS só deixa cada produtor
-- ver/alterar as próprias linhas. Num celular compartilhado, o Produtor B não
-- consegue reaproveitar o endpoint que o Produtor A registrou (o INSERT bate no
-- UNIQUE e o UPDATE é bloqueado pelo RLS). Esta função reatribui o endpoint ao
-- usuário logado de forma controlada:
--   - exige sessão (auth.uid());
--   - o user_id vem SEMPRE de auth.uid() (nunca do cliente);
--   - valida o formato mínimo da inscrição (endpoint https, chaves não vazias).
-- =============================================================================

create or replace function public.upsert_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_user_agent text default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_id uuid;
begin
  if v_user_id is null then
    raise exception 'Entre na sua conta para ativar os avisos.' using errcode = '42501';
  end if;

  if coalesce(btrim(p_endpoint), '') = ''
    or coalesce(btrim(p_p256dh), '') = ''
    or coalesce(btrim(p_auth), '') = '' then
    raise exception 'Inscrição de avisos incompleta.' using errcode = '22023';
  end if;

  if p_endpoint !~ '^https://' or char_length(p_endpoint) > 2048
    or char_length(p_p256dh) > 256 or char_length(p_auth) > 256 then
    raise exception 'Inscrição de avisos inválida.' using errcode = '22023';
  end if;

  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (v_user_id, p_endpoint, p_p256dh, p_auth, left(p_user_agent, 512))
  on conflict (endpoint) do update
    set user_id    = excluded.user_id,
        p256dh     = excluded.p256dh,
        auth       = excluded.auth,
        user_agent = excluded.user_agent,
        updated_at = now()
  returning id into v_id;

  return v_id;
end;
$$;

revoke execute on function public.upsert_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.upsert_push_subscription(text, text, text, text) to authenticated, service_role;

-- Recarrega o cache do PostgREST para a RPC ficar disponível na hora.
notify pgrst, 'reload schema';
