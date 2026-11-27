import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, TablesInsert } from "@/lib/database.types";
import { parseReceivedLines } from "@/domain/receiving-groups";
import type { LocalReceipt, LocalReturnReceipt } from "@/lib/offline/db";
import { classifyRemoteError, type RemoteFailureKind, type RemoteResult } from "@/lib/offline/nfe-repository";

const BUCKET = "receipts";

export type ReceiptInsertPayload = Pick<
  TablesInsert<"receipts">,
  "id" | "user_id" | "appointment_id" | "delivered_at" | "storage_path" | "mime_type" | "file_size_bytes" | "notes"
>;

/** Contrato do servidor (tabela `public.receipts` + bucket privado `receipts`), mockável nos testes. */
export interface ReceiptsRemoteRepository {
  listMyReceipts(userId: string): Promise<RemoteResult<LocalReceipt[]>>;
  /** Comprovantes de Devolução emitidos pela ARISBA para o usuário (RLS: só os próprios). */
  listMyReturnReceipts(userId: string): Promise<RemoteResult<LocalReturnReceipt[]>>;
  uploadFile(storagePath: string, blob: Blob, mimeType: string): Promise<RemoteResult>;
  insertReceipt(payload: ReceiptInsertPayload): Promise<RemoteResult<LocalReceipt>>;
  downloadFile(storagePath: string): Promise<RemoteResult<Blob>>;
  removeFile(storagePath: string): Promise<RemoteResult>;
  /** `true` se uma linha foi apagada; `false` se ela já não existia (ou o RLS bloqueou). */
  deleteReceipt(id: string): Promise<RemoteResult<boolean>>;
}

interface StorageLikeError {
  name?: string;
  message?: string;
  status?: number;
  statusCode?: string;
}

/** Classifica erros do Storage (StorageApiError / StorageUnknownError). Exportado para teste. */
export function classifyStorageError(error: unknown): RemoteFailureKind {
  const { name, message, status, statusCode } = (error ?? {}) as StorageLikeError;
  const code = status ?? (statusCode ? Number(statusCode) : undefined);
  if (name === "StorageUnknownError" || error instanceof TypeError) return "retryable";
  if (message && /fetch|network|timeout/i.test(message)) return "retryable";
  if (code === undefined || Number.isNaN(code)) return "retryable";
  if (code === 0 || code >= 500 || code === 401 || code === 408 || code === 429) return "retryable";
  if (code === 409) return "conflict";
  return "rejected";
}

function dbFailure(error: unknown): { ok: false; kind: RemoteFailureKind; message: string } {
  return { ok: false, kind: classifyRemoteError(error), message: (error as { message?: string })?.message ?? "erro" };
}

function storageFailure(error: unknown): { ok: false; kind: RemoteFailureKind; message: string } {
  return { ok: false, kind: classifyStorageError(error), message: (error as { message?: string })?.message ?? "erro" };
}

/** Adaptador real. RLS/Storage exigem caminho `<auth.uid()>/...` e dono = usuário logado. */
export function createSupabaseReceiptsRepository(supabase: SupabaseClient<Database>): ReceiptsRemoteRepository {
  return {
    async listMyReturnReceipts(userId) {
      try {
        const { data, error } = await supabase
          .from("return_receipts")
          .select("*")
          .eq("user_id", userId)
          .order("issued_at", { ascending: false });
        if (error) return dbFailure(error);
        // Linhas conferidas com o schema do domínio antes de irem para o aparelho.
        return { ok: true, data: (data ?? []).map((row) => ({ ...row, items: parseReceivedLines(row.items) })) };
      } catch (error) {
        return dbFailure(error);
      }
    },

    async listMyReceipts(userId) {
      try {
        const { data, error } = await supabase
          .from("receipts")
          .select("*")
          .eq("user_id", userId)
          .order("delivered_at", { ascending: false });
        return error ? dbFailure(error) : { ok: true, data: data ?? [] };
      } catch (error) {
        return dbFailure(error);
      }
    },

    async uploadFile(storagePath, blob, mimeType) {
      try {
        const { error } = await supabase.storage
          .from(BUCKET)
          .upload(storagePath, blob, { contentType: mimeType, upsert: false });
        return error ? storageFailure(error) : { ok: true, data: undefined };
      } catch (error) {
        return storageFailure(error);
      }
    },

    async insertReceipt(payload) {
      try {
        const { data, error } = await supabase.from("receipts").insert(payload).select("*").single();
        return error ? dbFailure(error) : { ok: true, data };
      } catch (error) {
        return dbFailure(error);
      }
    },

    async downloadFile(storagePath) {
      try {
        const { data, error } = await supabase.storage.from(BUCKET).download(storagePath);
        if (error || !data) return storageFailure(error ?? { status: 404, message: "Arquivo não encontrado" });
        return { ok: true, data };
      } catch (error) {
        return storageFailure(error);
      }
    },

    async removeFile(storagePath) {
      try {
        const { error } = await supabase.storage.from(BUCKET).remove([storagePath]);
        return error ? storageFailure(error) : { ok: true, data: undefined };
      } catch (error) {
        return storageFailure(error);
      }
    },

    async deleteReceipt(id) {
      try {
        const { data, error } = await supabase.from("receipts").delete().eq("id", id).select("id");
        return error ? dbFailure(error) : { ok: true, data: (data ?? []).length > 0 };
      } catch (error) {
        return dbFailure(error);
      }
    },
  };
}
