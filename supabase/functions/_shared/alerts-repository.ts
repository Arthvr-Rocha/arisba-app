/**
 * `AlertsRepository` sobre a API REST do Supabase (PostgREST) com a chave de
 * serviço — só `fetch`, sem SDK. Roda exclusivamente na Edge Function: a
 * chave de serviço nunca chega ao navegador.
 */
import type { AlertMilestone } from "./deadline-rules.ts";
import type { AlertLogRow, AlertsRepository, CandidateRecord, StoredPushSubscription } from "./milestone-dispatch.ts";

/** Linhas por página (o PostgREST do Supabase limita a 1000 por padrão). */
export const PAGE_SIZE = 1000;
/** Ids por filtro `in.(...)` para não estourar o tamanho da URL. */
export const IN_CHUNK_SIZE = 100;

export interface RestRepositoryConfig {
  supabaseUrl: string;
  serviceKey: string;
  fetchImpl?: typeof fetch;
}

export class SupabaseRestError extends Error {
  constructor(
    readonly status: number,
    readonly path: string,
  ) {
    super(`Supabase REST ${status} em ${path}`);
    this.name = "SupabaseRestError";
  }
}

function chunk<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) chunks.push(items.slice(index, index + size));
  return chunks;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Só uuids entram nos filtros (defesa contra injeção na query do PostgREST). */
function assertUuid(id: string): string {
  if (!UUID_PATTERN.test(id)) throw new RangeError(`Id inválido: ${id}`);
  return id;
}

function uuidList(ids: readonly string[]): string {
  return `in.(${ids.map(assertUuid).join(",")})`;
}

function isoDate(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new RangeError(`Data inválida: ${value}`);
  return value;
}

export function createRestAlertsRepository(config: RestRepositoryConfig): AlertsRepository {
  const base = `${config.supabaseUrl.replace(/\/+$/, "")}/rest/v1`;
  const fetchImpl = config.fetchImpl ?? fetch;

  // Chaves novas (sb_secret_…) vão só no `apikey`; a service_role legada (JWT) também no Authorization.
  const authHeaders: Record<string, string> = { apikey: config.serviceKey };
  if (config.serviceKey.split(".").length === 3) authHeaders.Authorization = `Bearer ${config.serviceKey}`;

  async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const response = await fetchImpl(`${base}/${path}`, {
      ...init,
      headers: { ...authHeaders, Accept: "application/json", ...(init.headers as Record<string, string> | undefined) },
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new SupabaseRestError(response.status, path.split("?")[0] ?? path);
    }
    if (response.status === 204) return [] as T;
    const text = await response.text();
    return (text ? JSON.parse(text) : []) as T;
  }

  async function getAll<T>(pathWithQuery: string): Promise<T[]> {
    const rows: T[] = [];
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const page = await request<T[]>(`${pathWithQuery}&limit=${PAGE_SIZE}&offset=${offset}`);
      rows.push(...page);
      if (page.length < PAGE_SIZE) return rows;
    }
  }

  return {
    async listCandidateRecords(after, until) {
      return getAll<CandidateRecord>(
        `nfe_records?select=id,user_id,due_date,label&status=eq.active` +
          `&due_date=gt.${isoDate(after)}&due_date=lte.${isoDate(until)}&order=due_date.asc,id.asc`,
      );
    },

    async listAlertLogs(recordIds) {
      const rows: AlertLogRow[] = [];
      for (const ids of chunk(recordIds, IN_CHUNK_SIZE)) {
        rows.push(
          ...(await getAll<AlertLogRow>(
            `nfe_alert_logs?select=nfe_record_id,milestone&nfe_record_id=${uuidList(ids)}&order=id.asc`,
          )),
        );
      }
      return rows;
    },

    async listSubscriptions(userIds) {
      const rows: StoredPushSubscription[] = [];
      for (const ids of chunk(userIds, IN_CHUNK_SIZE)) {
        rows.push(
          ...(await getAll<StoredPushSubscription>(
            `push_subscriptions?select=id,user_id,endpoint,p256dh,auth&user_id=${uuidList(ids)}&order=id.asc`,
          )),
        );
      }
      return rows;
    },

    async deleteSubscription(id) {
      await request(`push_subscriptions?id=eq.${assertUuid(id)}`, {
        method: "DELETE",
        headers: { Prefer: "return=minimal" },
      });
    },

    async insertAlertLogs(rows: readonly { nfe_record_id: string; milestone: AlertMilestone }[]) {
      if (rows.length === 0) return 0;
      rows.forEach((row) => assertUuid(row.nfe_record_id));
      const inserted = await request<unknown[]>("nfe_alert_logs?on_conflict=nfe_record_id,milestone&select=id", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Prefer: "resolution=ignore-duplicates,return=representation",
        },
        body: JSON.stringify(rows),
      });
      return inserted.length;
    },
  };
}
