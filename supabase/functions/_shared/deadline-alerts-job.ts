/**
 * Montagem HTTP do job `send-deadline-alerts` (sem nada específico do Deno,
 * para ser testada no Vitest). A Edge Function só injeta `Deno.env` e `fetch`.
 */
import { createRestAlertsRepository } from "./alerts-repository.ts";
import { todayInBahia } from "./deadline-rules.ts";
import { runDeadlineAlerts, type DispatchSummary } from "./milestone-dispatch.ts";
import { prepareVapid, sendWebPush } from "./web-push.ts";

/** Segredo mínimo aceito para `CRON_SECRET` (gere com 32+ caracteres aleatórios). */
export const MIN_CRON_SECRET_LENGTH = 16;

export type EnvReader = (name: string) => string | undefined;

export class JobConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "JobConfigError";
  }
}

async function sha256(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}

/**
 * `Authorization: Bearer <CRON_SECRET>` com comparação em tempo constante
 * (compara os hashes). Sem segredo configurado (ou curto demais) → sempre recusa.
 */
export async function isAuthorizedCronRequest(authorization: string | null, cronSecret: string | undefined): Promise<boolean> {
  const secret = cronSecret?.trim() ?? "";
  if (secret.length < MIN_CRON_SECRET_LENGTH || !authorization) return false;
  const match = /^Bearer (.+)$/.exec(authorization.trim());
  if (!match?.[1]) return false;
  const [given, expected] = await Promise.all([sha256(match[1]), sha256(secret)]);
  let diff = 0;
  for (let index = 0; index < expected.length; index += 1) diff |= (given[index] ?? 0) ^ (expected[index] ?? 0);
  return diff === 0;
}

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
}

export interface HandlerDeps {
  cronSecret: string | undefined;
  run: () => Promise<DispatchSummary>;
  logError?: (message: string, error?: unknown) => void;
}

/** Handler HTTP: 401 sem o segredo, 405 fora de POST, 200 com o resumo, 500 sem detalhes internos. */
export function createDeadlineAlertsHandler(deps: HandlerDeps): (request: Request) => Promise<Response> {
  const logError = deps.logError ?? ((message, error) => console.error(message, error));
  return async (request) => {
    if ((deps.cronSecret?.trim().length ?? 0) < MIN_CRON_SECRET_LENGTH) {
      logError("CRON_SECRET ausente ou curto demais: todas as chamadas serão recusadas.");
    }
    if (!(await isAuthorizedCronRequest(request.headers.get("authorization"), deps.cronSecret))) {
      return json(401, { error: "unauthorized" });
    }
    if (request.method !== "POST") return json(405, { error: "method_not_allowed" }, { Allow: "POST" });

    try {
      return json(200, await deps.run());
    } catch (error) {
      logError("send-deadline-alerts falhou", error);
      return json(500, { error: error instanceof JobConfigError ? "misconfigured" : "internal_error" });
    }
  };
}

function required(env: EnvReader, name: string): string {
  const value = env(name)?.trim();
  if (!value) throw new JobConfigError(`Variável ${name} não configurada na Edge Function.`);
  return value;
}

export interface JobFromEnvOptions {
  fetchImpl?: typeof fetch;
  now?: () => Date;
  logError?: (message: string, error?: unknown) => void;
}

/**
 * Lê os segredos da Edge Function e devolve a execução do job.
 * `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` são injetados pelo Supabase;
 * `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` e `CRON_SECRET`
 * vêm de `supabase secrets set`.
 */
export function createJobFromEnv(env: EnvReader, options: JobFromEnvOptions = {}): () => Promise<DispatchSummary> {
  return async () => {
    const vapid = await prepareVapid({
      publicKey: required(env, "VAPID_PUBLIC_KEY"),
      privateKey: required(env, "VAPID_PRIVATE_KEY"),
      subject: required(env, "VAPID_SUBJECT"),
    }).catch((error: unknown) => {
      throw new JobConfigError(error instanceof Error ? error.message : "Chaves VAPID inválidas.");
    });

    const repository = createRestAlertsRepository({
      supabaseUrl: required(env, "SUPABASE_URL"),
      serviceKey: required(env, "SUPABASE_SERVICE_ROLE_KEY"),
      fetchImpl: options.fetchImpl,
    });

    return runDeadlineAlerts({
      repository,
      today: todayInBahia(options.now?.() ?? new Date()),
      send: async (subscription, payload) =>
        (await sendWebPush({ subscription, payload: JSON.stringify(payload), vapid, fetchImpl: options.fetchImpl }))
          .status,
      onError: options.logError,
    });
  };
}
