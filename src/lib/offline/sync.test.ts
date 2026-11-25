import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import type { Tables } from "@/lib/database.types";
import { clearOfflineDb, getLocalNfeRecord, listSyncQueue, putLocalNfeRecord } from "./db";
import {
  classifyRemoteError,
  type NfeRemoteRepository,
  type NfeUpsertPayload,
  type RemoteFailureKind,
  type RemoteResult,
} from "./nfe-repository";
import { DUPLICATE_CHNFE_MESSAGE, NfeSyncService, REJECTED_SYNC_MESSAGE } from "./sync";

const USER = "00000000-0000-4000-8000-0000000000aa";
const NOW = new Date("2026-11-24T15:00:00Z"); // 12:00 em America/Bahia
// Chave válida (BA, nov/2024, modelo 55) e outra variação válida (série 2).
const KEY_A = "29241112345678000195550010000001231123456787";

type Row = Tables<"nfe_records">;

/** Servidor em memória: upsert idempotente por id, unicidade (user_id, ch_nfe), falhas programáveis. */
class FakeRemote implements NfeRemoteRepository {
  rows = new Map<string, Row>();
  calls: string[] = [];
  /** Próximas falhas a devolver (uma por chamada de escrita). */
  failures: RemoteFailureKind[] = [];
  offline = false;

  private fail(): { ok: false; kind: RemoteFailureKind; message: string } | null {
    if (this.offline) return { ok: false, kind: "retryable", message: "Failed to fetch" };
    const kind = this.failures.shift();
    return kind ? { ok: false, kind, message: kind } : null;
  }

  async upsert(payload: NfeUpsertPayload): Promise<RemoteResult<Row | null>> {
    this.calls.push(`upsert:${payload.id}`);
    const failure = this.fail();
    if (failure) return failure;
    const duplicate = [...this.rows.values()].some(
      (row) => row.id !== payload.id && row.user_id === payload.user_id && payload.ch_nfe && row.ch_nfe === payload.ch_nfe,
    );
    if (duplicate) return { ok: false, kind: "conflict", message: "duplicate key value (23505)" };

    const id = payload.id ?? "";
    const existing = this.rows.get(id);
    const row: Row = {
      id,
      user_id: payload.user_id,
      emission_date: payload.emission_date,
      due_date: "server-computed",
      label: payload.label ?? null,
      ch_nfe: payload.ch_nfe ?? null,
      photo_path: payload.photo_path ?? null,
      status: payload.status ?? "active",
      returned_at: payload.returned_at ?? null,
      created_at: existing?.created_at ?? "2026-11-24T15:00:01Z",
      updated_at: "2026-11-24T15:00:02Z",
    };
    this.rows.set(row.id, row);
    return { ok: true, data: row };
  }

  async delete(id: string): Promise<RemoteResult> {
    this.calls.push(`delete:${id}`);
    const failure = this.fail();
    if (failure) return failure;
    this.rows.delete(id);
    return { ok: true, data: undefined };
  }

  async listForUser(userId: string): Promise<RemoteResult<Row[]>> {
    this.calls.push("list");
    if (this.offline) return { ok: false, kind: "retryable", message: "Failed to fetch" };
    return { ok: true, data: [...this.rows.values()].filter((row) => row.user_id === userId) };
  }
}

let remote: FakeRemote;
let service: NfeSyncService;

beforeEach(async () => {
  await clearOfflineDb();
  remote = new FakeRemote();
  service = new NfeSyncService(remote, { now: () => NOW });
});

async function createOk(input: { emissionDate: string; label?: string; chNFe?: string }) {
  const result = await service.createNfeRecord(USER, input);
  if (!result.ok) throw new Error(`createNfeRecord falhou: ${JSON.stringify(result)}`);
  return result.record;
}

describe("createNfeRecord", () => {
  it("valida, calcula vencimento e grava pendente + fila, sem chamar o servidor", async () => {
    const record = await createOk({ emissionDate: "2026-03-10", label: "Glifosato lote 1" });
    expect(record).toMatchObject({
      user_id: USER,
      emission_date: "2026-03-10",
      due_date: "2027-03-10",
      status: "active",
      syncStatus: "pending",
    });
    expect(record.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(await getLocalNfeRecord(record.id)).toEqual(record);
    const queue = await listSyncQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({ entity: "nfe_records", operation: "create", recordId: record.id });
    expect(queue[0]?.payload).not.toHaveProperty("due_date");
    expect(remote.calls).toEqual([]);
  });

  it("rejeita data futura (referência: hoje em America/Bahia)", async () => {
    const result = await service.createNfeRecord(USER, { emissionDate: "2026-11-25" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.fieldErrors.emissionDate).toBeDefined();
    expect(await listSyncQueue()).toEqual([]);
  });

  it("rejeita chave já cadastrada no aparelho", async () => {
    await createOk({ emissionDate: "2024-11-05", chNFe: KEY_A });
    const result = await service.createNfeRecord(USER, { emissionDate: "2024-11-06", chNFe: KEY_A });
    expect(result).toMatchObject({ ok: false, fieldErrors: { chNFe: DUPLICATE_CHNFE_MESSAGE } });
  });
});

describe("flushNfeSyncQueue", () => {
  it("criação offline → flush online sem duplicar (idempotente)", async () => {
    remote.offline = true;
    const record = await createOk({ emissionDate: "2026-03-10" });

    const offlineReport = await service.flushNfeSyncQueue();
    expect(offlineReport).toMatchObject({ synced: 0, remaining: 1, stoppedRetryable: true });
    expect((await listSyncQueue())[0]?.retryCount).toBe(1);
    expect((await getLocalNfeRecord(record.id))?.syncStatus).toBe("pending");

    remote.offline = false;
    const onlineReport = await service.flushNfeSyncQueue();
    expect(onlineReport).toMatchObject({ synced: 1, remaining: 0, stoppedRetryable: false });
    expect(remote.rows.size).toBe(1);
    expect((await getLocalNfeRecord(record.id))?.syncStatus).toBe("synced");

    // Flush de novo não reenvia nada.
    expect(await service.flushNfeSyncQueue()).toMatchObject({ synced: 0, remaining: 0 });
    expect(remote.calls.filter((call) => call.startsWith("upsert"))).toHaveLength(2); // 1 offline + 1 ok
  });

  it("reenvio após falha no meio do caminho não duplica (upsert por id)", async () => {
    const record = await createOk({ emissionDate: "2026-03-10" });
    await remote.upsert({ ...(await listSyncQueue())[0]!.payload as unknown as NfeUpsertPayload }); // servidor já recebeu
    await service.flushNfeSyncQueue();
    expect(remote.rows.size).toBe(1);
    expect(remote.rows.get(record.id)?.status).toBe("active");
  });

  it("criar e excluir offline antes de sincronizar → nenhuma chamada ao servidor", async () => {
    remote.offline = true;
    const record = await createOk({ emissionDate: "2026-03-10" });
    const { remoteDeleteQueued } = await service.deleteNfeRecord(record.id);
    expect(remoteDeleteQueued).toBe(false);
    expect(await getLocalNfeRecord(record.id)).toBeUndefined();
    expect(await listSyncQueue()).toEqual([]);

    remote.offline = false;
    await service.flushNfeSyncQueue();
    expect(remote.calls).toEqual([]);
  });

  it("excluir registro já sincronizado enfileira delete remoto", async () => {
    const record = await createOk({ emissionDate: "2026-03-10" });
    await service.flushNfeSyncQueue();
    const { remoteDeleteQueued } = await service.deleteNfeRecord(record.id);
    expect(remoteDeleteQueued).toBe(true);
    await service.flushNfeSyncQueue();
    expect(remote.rows.has(record.id)).toBe(false);
    expect(remote.calls.at(-1)).toBe(`delete:${record.id}`);
  });

  it("marcar como devolvida offline → sincroniza depois preservando o estado", async () => {
    const record = await createOk({ emissionDate: "2026-03-10" });
    await service.flushNfeSyncQueue();

    remote.offline = true;
    const returned = await service.markNfeReturned(record.id);
    expect(returned).toMatchObject({ status: "returned", returned_at: NOW.toISOString(), syncStatus: "pending" });
    await service.flushNfeSyncQueue();
    expect(remote.rows.get(record.id)?.status).toBe("active");

    remote.offline = false;
    await service.flushNfeSyncQueue();
    expect(remote.rows.get(record.id)).toMatchObject({ status: "returned", returned_at: NOW.toISOString() });
    expect(await getLocalNfeRecord(record.id)).toMatchObject({ status: "returned", syncStatus: "synced" });
  });

  it("criar + devolver offline envia na ordem (create antes de mark_returned)", async () => {
    remote.offline = true;
    const record = await createOk({ emissionDate: "2026-03-10" });
    await service.markNfeReturned(record.id);
    remote.offline = false;
    remote.calls = [];
    await service.flushNfeSyncQueue();
    expect(remote.calls).toEqual([`upsert:${record.id}`, `upsert:${record.id}`]);
    expect(remote.rows.get(record.id)?.status).toBe("returned");
  });

  it("conflito 23505 de ch_nfe marca erro local e não trava o próximo item", async () => {
    // Mesma chave já cadastrada pelo usuário em outro aparelho.
    remote.rows.set("other-device", {
      id: "other-device",
      user_id: USER,
      emission_date: "2024-11-05",
      due_date: "2025-11-05",
      label: null,
      ch_nfe: KEY_A,
      photo_path: null,
      status: "active",
      returned_at: null,
      created_at: "2024-11-05T00:00:00Z",
      updated_at: "2024-11-05T00:00:00Z",
    });

    const duplicated = await createOk({ emissionDate: "2024-11-05", chNFe: KEY_A });
    await service.markNfeReturned(duplicated.id); // segunda operação do mesmo registro
    const next = await createOk({ emissionDate: "2026-02-01", label: "Próximo" });

    const report = await service.flushNfeSyncQueue();
    expect(report).toMatchObject({ failed: 1, synced: 1, remaining: 0 });
    expect(await getLocalNfeRecord(duplicated.id)).toMatchObject({
      syncStatus: "error",
      syncError: DUPLICATE_CHNFE_MESSAGE,
    });
    expect(await getLocalNfeRecord(next.id)).toMatchObject({ syncStatus: "synced" });
    expect(remote.rows.has(next.id)).toBe(true);
    expect(await listSyncQueue()).toEqual([]);
  });

  it("rejeição definitiva marca erro genérico e segue a fila", async () => {
    const first = await createOk({ emissionDate: "2026-01-01" });
    const second = await createOk({ emissionDate: "2026-01-02" });
    remote.failures = ["rejected"];
    const report = await service.flushNfeSyncQueue();
    expect(report).toMatchObject({ failed: 1, synced: 1 });
    expect(await getLocalNfeRecord(first.id)).toMatchObject({ syncStatus: "error", syncError: REJECTED_SYNC_MESSAGE });
    expect(await getLocalNfeRecord(second.id)).toMatchObject({ syncStatus: "synced" });
  });

  it("falha de rede para a fila sem pular a ordem", async () => {
    const first = await createOk({ emissionDate: "2026-01-01" });
    await createOk({ emissionDate: "2026-01-02" });
    remote.failures = ["retryable"];
    const report = await service.flushNfeSyncQueue();
    expect(report).toMatchObject({ synced: 0, remaining: 2, stoppedRetryable: true });
    expect(remote.calls).toEqual([`upsert:${first.id}`]);
  });

  it("chamadas simultâneas compartilham o mesmo flush", async () => {
    await createOk({ emissionDate: "2026-01-01" });
    const [a, b] = await Promise.all([service.flushNfeSyncQueue(), service.flushNfeSyncQueue()]);
    expect(a).toBe(b);
    expect(remote.calls).toHaveLength(1);
  });
});

describe("pullNfeRecords", () => {
  it("traz registros do servidor como synced", async () => {
    await remote.upsert({ id: "srv-1", user_id: USER, emission_date: "2026-01-10", status: "active" });
    const report = await service.pullNfeRecords(USER);
    expect(report).toMatchObject({ ok: true, updated: 1 });
    expect(await getLocalNfeRecord("srv-1")).toMatchObject({ syncStatus: "synced", emission_date: "2026-01-10" });
  });

  it("não sobrescreve alteração local pendente", async () => {
    const record = await createOk({ emissionDate: "2026-03-10" });
    await service.flushNfeSyncQueue();
    await service.markNfeReturned(record.id); // pendente, ainda não enviado

    const report = await service.pullNfeRecords(USER); // servidor ainda diz "active"
    expect(report.skippedPending).toBe(1);
    expect(await getLocalNfeRecord(record.id)).toMatchObject({ status: "returned", syncStatus: "pending" });
  });

  it("remove registros synced que sumiram do servidor, mas mantém pendentes e com erro", async () => {
    const base = {
      user_id: USER,
      emission_date: "2026-01-01",
      due_date: "2027-01-01",
      label: null,
      ch_nfe: null,
      photo_path: null,
      status: "active" as const,
      returned_at: null,
      created_at: "x",
      updated_at: "x",
    };
    await putLocalNfeRecord({ ...base, id: "gone", syncStatus: "synced" });
    await putLocalNfeRecord({ ...base, id: "broken", syncStatus: "error", syncError: "x" });
    const pending = await createOk({ emissionDate: "2026-01-01" });

    const report = await service.pullNfeRecords(USER);
    expect(report.removed).toBe(1);
    expect(await getLocalNfeRecord("gone")).toBeUndefined();
    expect(await getLocalNfeRecord("broken")).toBeDefined();
    expect(await getLocalNfeRecord(pending.id)).toBeDefined();
  });

  it("sem rede não altera nada", async () => {
    remote.offline = true;
    expect(await service.pullNfeRecords(USER)).toMatchObject({ ok: false });
  });
});

describe("classifyRemoteError", () => {
  it.each([
    [{ code: "23505", message: "duplicate key" }, "conflict"],
    [{ code: "", message: "TypeError: Failed to fetch" }, "retryable"],
    [new TypeError("Failed to fetch"), "retryable"],
    [{ code: "PGRST301", message: "JWT expired" }, "retryable"],
    [{ code: "42501", message: "new row violates row-level security policy" }, "rejected"],
    [{ code: "23514", message: "check constraint" }, "rejected"],
  ] as const)("%j → %s", (error, expected) => {
    expect(classifyRemoteError(error)).toBe(expected);
  });
});
