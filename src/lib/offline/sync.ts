import { calculateDueDate, todayInBahia } from "@/domain/deadlines";
import { buildCreateNfeRecordSchema, type CreateNfeRecordInput } from "@/domain/schemas";
import type { Json } from "@/lib/database.types";
import {
  addToSyncQueue,
  listLocalNfeRecords,
  listSyncQueue,
  openOfflineDb,
  type LocalNfeRecord,
  type SyncOperation,
} from "./db";
import type { NfeRemoteRepository, NfeUpsertPayload } from "./nfe-repository";

export const DUPLICATE_CHNFE_MESSAGE = "Esta chave de NF-e já está cadastrada.";
export const REJECTED_SYNC_MESSAGE = "O servidor não aceitou esta nota. Exclua e cadastre de novo.";

export type NfeFormField = "emissionDate" | "label" | "chNFe";

export type CreateNfeResult =
  | { ok: true; record: LocalNfeRecord }
  | { ok: false; message: string; fieldErrors: Partial<Record<NfeFormField, string>> };

export interface FlushReport {
  /** Operações enviadas com sucesso. */
  synced: number;
  /** Operações descartadas por conflito/rejeição (registro marcado com erro). */
  failed: number;
  /** Operações que continuam na fila. */
  remaining: number;
  /** Parou por falta de rede/sessão (as demais ficam para depois, em ordem). */
  stoppedRetryable: boolean;
}

export interface PullReport {
  ok: boolean;
  updated: number;
  removed: number;
  skippedPending: number;
}

export interface NfeSyncServiceOptions {
  now?: () => Date;
}

/** Campos que vão para o servidor (sem `due_date`, `created_at`, `updated_at`). */
export function toUpsertPayload(record: LocalNfeRecord): NfeUpsertPayload {
  return {
    id: record.id,
    user_id: record.user_id,
    emission_date: record.emission_date,
    label: record.label,
    ch_nfe: record.ch_nfe,
    photo_path: record.photo_path,
    status: record.status,
    returned_at: record.returned_at,
  };
}

function isNfeOperation(operation: SyncOperation): boolean {
  return operation.entity === "nfe_records";
}

/**
 * Motor de sincronização offline-first das NF-e.
 * Toda mutação grava primeiro no IndexedDB (otimista) e entra na `sync_queue`
 * na mesma transação; `flushNfeSyncQueue` envia em ordem FIFO (`seq`).
 */
export class NfeSyncService {
  private flushing: Promise<FlushReport> | null = null;

  constructor(
    private readonly repository: NfeRemoteRepository,
    private readonly options: NfeSyncServiceOptions = {},
  ) {}

  private now(): Date {
    return this.options.now?.() ?? new Date();
  }

  listNfeRecords(userId: string): Promise<LocalNfeRecord[]> {
    return listLocalNfeRecords(userId);
  }

  async pendingOperationsCount(): Promise<number> {
    return (await listSyncQueue()).filter(isNfeOperation).length;
  }

  /** Valida (data não futura em America/Bahia, chave Módulo 11) e grava offline. */
  async createNfeRecord(userId: string, input: CreateNfeRecordInput): Promise<CreateNfeResult> {
    const parsed = buildCreateNfeRecordSchema(todayInBahia(this.now())).safeParse(input);
    if (!parsed.success) {
      const fieldErrors: Partial<Record<NfeFormField, string>> = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === "emissionDate" || field === "label" || field === "chNFe") fieldErrors[field] ??= issue.message;
      }
      return { ok: false, message: "Revise os campos destacados.", fieldErrors };
    }

    const { emissionDate, label, chNFe } = parsed.data;
    if (chNFe !== undefined) {
      const duplicate = (await listLocalNfeRecords(userId)).some((record) => record.ch_nfe === chNFe);
      if (duplicate) {
        return { ok: false, message: DUPLICATE_CHNFE_MESSAGE, fieldErrors: { chNFe: DUPLICATE_CHNFE_MESSAGE } };
      }
    }

    const nowIso = this.now().toISOString();
    const record: LocalNfeRecord = {
      id: crypto.randomUUID(),
      user_id: userId,
      emission_date: emissionDate,
      due_date: calculateDueDate(emissionDate),
      label: label ?? null,
      ch_nfe: chNFe ?? null,
      photo_path: null,
      status: "active",
      returned_at: null,
      created_at: nowIso,
      updated_at: nowIso,
      syncStatus: "pending",
    };

    const db = await openOfflineDb();
    const tx = db.transaction(["nfe_records", "sync_queue"], "readwrite");
    await tx.objectStore("nfe_records").put(record);
    await addToSyncQueue(tx.objectStore("sync_queue"), {
      entity: "nfe_records",
      recordId: record.id,
      operation: "create",
      payload: toUpsertPayload(record) as unknown as Json,
    });
    await tx.done;
    return { ok: true, record };
  }

  /** Marca como devolvida (otimista) e enfileira o envio. */
  async markNfeReturned(id: string): Promise<LocalNfeRecord | null> {
    const db = await openOfflineDb();
    const tx = db.transaction(["nfe_records", "sync_queue"], "readwrite");
    const current = await tx.objectStore("nfe_records").get(id);
    if (!current || current.status === "returned") {
      await tx.done;
      return current ?? null;
    }

    const nowIso = this.now().toISOString();
    const updated: LocalNfeRecord = {
      ...current,
      status: "returned",
      returned_at: nowIso,
      updated_at: nowIso,
      syncStatus: "pending",
      syncError: undefined,
    };
    await tx.objectStore("nfe_records").put(updated);
    await addToSyncQueue(tx.objectStore("sync_queue"), {
      entity: "nfe_records",
      recordId: id,
      operation: "mark_returned",
      payload: toUpsertPayload(updated) as unknown as Json,
    });
    await tx.done;
    return updated;
  }

  /**
   * Exclui localmente. Se a criação ainda não chegou ao servidor, apenas
   * descarta as operações pendentes (nenhuma chamada remota).
   */
  async deleteNfeRecord(id: string): Promise<{ remoteDeleteQueued: boolean }> {
    const db = await openOfflineDb();
    const tx = db.transaction(["nfe_records", "sync_queue"], "readwrite");
    const queue = tx.objectStore("sync_queue");
    const operations = (await queue.getAll()).filter((op) => isNfeOperation(op) && op.recordId === id);
    const neverReachedServer = operations.some((op) => op.operation === "create");

    await Promise.all(operations.map((op) => queue.delete(op.id)));
    await tx.objectStore("nfe_records").delete(id);

    if (!neverReachedServer) {
      await addToSyncQueue(queue, { entity: "nfe_records", recordId: id, operation: "delete", payload: { id } });
    }
    await tx.done;
    return { remoteDeleteQueued: !neverReachedServer };
  }

  /** Envia a fila de NF-e em ordem FIFO. Chamadas simultâneas compartilham a mesma execução. */
  flushNfeSyncQueue(): Promise<FlushReport> {
    this.flushing ??= this.runFlush().finally(() => {
      this.flushing = null;
    });
    return this.flushing;
  }

  private async runFlush(): Promise<FlushReport> {
    const report: FlushReport = { synced: 0, failed: 0, remaining: 0, stoppedRetryable: false };
    const db = await openOfflineDb();
    const operations = (await listSyncQueue()).filter(isNfeOperation);

    for (const operation of operations) {
      // Pode ter sido descartada ao tratar um conflito anterior do mesmo registro.
      if (!(await db.get("sync_queue", operation.id))) continue;

      const result =
        operation.operation === "delete"
          ? await this.repository.delete(operation.recordId)
          : await this.repository.upsert(operation.payload as unknown as NfeUpsertPayload);

      if (result.ok) {
        const serverRow = operation.operation === "delete" ? null : (result.data as LocalNfeRecord | null);
        await this.completeOperation(operation, serverRow);
        report.synced += 1;
        continue;
      }

      if (result.kind === "retryable") {
        await db.put("sync_queue", { ...operation, retryCount: operation.retryCount + 1 });
        report.stoppedRetryable = true;
        break;
      }

      await this.failRecord(
        operation.recordId,
        result.kind === "conflict" ? DUPLICATE_CHNFE_MESSAGE : REJECTED_SYNC_MESSAGE,
      );
      report.failed += 1;
    }

    report.remaining = (await listSyncQueue()).filter(isNfeOperation).length;
    return report;
  }

  /** Remove a operação; se não restar nada do registro, ele fica `synced` (com a linha do servidor). */
  private async completeOperation(operation: SyncOperation, serverRow: LocalNfeRecord | null): Promise<void> {
    const db = await openOfflineDb();
    const tx = db.transaction(["nfe_records", "sync_queue"], "readwrite");
    const queue = tx.objectStore("sync_queue");
    await queue.delete(operation.id);
    const stillPending = (await queue.getAll()).some(
      (op) => isNfeOperation(op) && op.recordId === operation.recordId,
    );
    const records = tx.objectStore("nfe_records");
    const local = await records.get(operation.recordId);
    if (local && !stillPending) {
      const base = serverRow ? { ...local, ...serverRow } : local;
      await records.put({ ...base, syncStatus: "synced", syncError: undefined });
    }
    await tx.done;
  }

  /** Conflito/rejeição: descarta as operações do registro e marca erro visível. */
  private async failRecord(recordId: string, message: string): Promise<void> {
    const db = await openOfflineDb();
    const tx = db.transaction(["nfe_records", "sync_queue"], "readwrite");
    const queue = tx.objectStore("sync_queue");
    const operations = (await queue.getAll()).filter((op) => isNfeOperation(op) && op.recordId === recordId);
    await Promise.all(operations.map((op) => queue.delete(op.id)));
    const records = tx.objectStore("nfe_records");
    const local = await records.get(recordId);
    if (local) await records.put({ ...local, syncStatus: "error", syncError: message });
    await tx.done;
  }

  /**
   * Traz as NF-e do servidor e mescla no aparelho, sem sobrescrever registros
   * com operações pendentes. Registros `synced` que sumiram do servidor
   * (excluídos em outro aparelho) são removidos.
   */
  async pullNfeRecords(userId: string): Promise<PullReport> {
    const result = await this.repository.listForUser(userId);
    if (!result.ok) return { ok: false, updated: 0, removed: 0, skippedPending: 0 };

    const db = await openOfflineDb();
    const tx = db.transaction(["nfe_records", "sync_queue"], "readwrite");
    const pendingIds = new Set(
      (await tx.objectStore("sync_queue").getAll()).filter(isNfeOperation).map((op) => op.recordId),
    );
    const records = tx.objectStore("nfe_records");
    const remoteIds = new Set(result.data.map((row) => row.id));
    const report: PullReport = { ok: true, updated: 0, removed: 0, skippedPending: 0 };

    for (const row of result.data) {
      if (pendingIds.has(row.id)) {
        report.skippedPending += 1;
        continue;
      }
      await records.put({ ...row, syncStatus: "synced" });
      report.updated += 1;
    }

    for (const local of await records.getAll()) {
      if (local.user_id !== userId || remoteIds.has(local.id) || pendingIds.has(local.id)) continue;
      if (local.syncStatus === "synced") {
        await records.delete(local.id);
        report.removed += 1;
      }
    }

    await tx.done;
    return report;
  }
}
