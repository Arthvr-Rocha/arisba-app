/**
 * Edge Function `send-deadline-alerts` (Deno / Supabase Edge Runtime).
 *
 * Toda a lógica (marcos 90/60/30/7, VAPID, RFC 8291, REST, autenticação)
 * fica em `../_shared/` e é testada no `npm test`. Aqui só entram os
 * globais do Deno — por isso este arquivo está fora do `tsc` do app.
 *
 * Deploy (a função autentica pelo CRON_SECRET, não por JWT do Supabase):
 *   supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:... CRON_SECRET=...
 *   supabase functions deploy send-deadline-alerts --no-verify-jwt
 *
 * Chamada diária (ex.: Supabase Cron + pg_net, 08h em America/Bahia = 11:00 UTC):
 *   POST https://<projeto>.supabase.co/functions/v1/send-deadline-alerts
 *   Authorization: Bearer <CRON_SECRET>
 *
 * Configuração em produção (25/11/2026): job pg_cron `arisba-send-deadline-alerts`
 * ('0 11 * * *') chamando `net.http_post` com o Bearer lido do Vault
 * (`vault.decrypted_secrets` where name = 'arisba_cron_secret'). O segredo nunca
 * fica no texto do job. VAPID_SUBJECT = URL do projeto Supabase (sem e-mail).
 */
import { createDeadlineAlertsHandler, createJobFromEnv } from "../_shared/deadline-alerts-job.ts";

const env = (name: string) => Deno.env.get(name);

Deno.serve(
  createDeadlineAlertsHandler({
    cronSecret: env("CRON_SECRET"),
    run: createJobFromEnv(env, { logError: (message, error) => console.error(message, error ?? "") }),
  }),
);
