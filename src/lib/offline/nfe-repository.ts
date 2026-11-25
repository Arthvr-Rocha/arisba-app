import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Tables, TablesInsert } from "@/lib/database.types";

/**
 * Campos enviados ao Supabase. Nunca inclui `due_date` (coluna GENERATED
 * ALWAYS no Postgres), nem `created_at`/`updated_at` (geridos pelo banco).
 */
export type NfeUpsertPayload = Pick<
  TablesInsert<"nfe_records">,
  "id" | "user_id" | "emission_date" | "label" | "ch_nfe" | "photo_path" | "status" | "returned_at"
>;

export type RemoteFailureKind =
  /** Sem rede / servidor inalcançável / sessão expirada: tentar de novo depois. */
  | "retryable"
  /** Violação de unicidade (Postgres 23505), ex.: mesma `ch_nfe` já cadastrada. */
  | "conflict"
  /** Rejeição definitiva (constraint, RLS...): não adianta reenviar. */
  | "rejected";

export type RemoteResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; kind: RemoteFailureKind; message: string };

/** Contrato do servidor usado pelo motor de sync (mockável nos testes). */
export interface NfeRemoteRepository {
  upsert(payload: NfeUpsertPayload): Promise<RemoteResult<Tables<"nfe_records"> | null>>;
  delete(id: string): Promise<RemoteResult>;
  listForUser(userId: string): Promise<RemoteResult<Tables<"nfe_records">[]>>;
}

interface PostgrestLikeError {
  code?: string;
  message?: string;
  status?: number;
}

const RETRYABLE_CODES = new Set(["PGRST301", "PGRST302", "401", "408", "429", "500", "502", "503", "504"]);

/** Classifica erros do PostgREST/supabase-js. Exportado para teste. */
export function classifyRemoteError(error: unknown): RemoteFailureKind {
  const { code, message, status } = (error ?? {}) as PostgrestLikeError;
  if (code === "23505") return "conflict";
  if (!code || RETRYABLE_CODES.has(code)) return "retryable";
  if (status !== undefined && (status === 0 || status >= 500 || status === 401 || status === 408 || status === 429)) {
    return "retryable";
  }
  if (message && /fetch|network|timeout/i.test(message)) return "retryable";
  return "rejected";
}

function failure(error: unknown): { ok: false; kind: RemoteFailureKind; message: string } {
  const message = (error as PostgrestLikeError | null)?.message ?? "Erro desconhecido";
  return { ok: false, kind: classifyRemoteError(error), message };
}

/** Adaptador real do Supabase. O RLS garante que só o dono lê/escreve. */
export function createSupabaseNfeRepository(supabase: SupabaseClient<Database>): NfeRemoteRepository {
  return {
    async upsert(payload) {
      try {
        const { data, error } = await supabase
          .from("nfe_records")
          .upsert(payload, { onConflict: "id" })
          .select()
          .maybeSingle();
        return error ? failure(error) : { ok: true, data };
      } catch (error) {
        return failure(error);
      }
    },

    async delete(id) {
      try {
        const { error } = await supabase.from("nfe_records").delete().eq("id", id);
        return error ? failure(error) : { ok: true, data: undefined };
      } catch (error) {
        return failure(error);
      }
    },

    async listForUser(userId) {
      try {
        const { data, error } = await supabase
          .from("nfe_records")
          .select("*")
          .eq("user_id", userId)
          .order("due_date", { ascending: true });
        return error ? failure(error) : { ok: true, data: data ?? [] };
      } catch (error) {
        return failure(error);
      }
    },
  };
}
