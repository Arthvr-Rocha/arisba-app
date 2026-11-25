import "fake-indexeddb/auto";
import { deleteDB, openDB } from "idb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  OFFLINE_DB_NAME,
  OFFLINE_DB_VERSION,
  OFFLINE_STORES,
  clearOfflineDb,
  closeOfflineDb,
  deleteLocalNfeRecord,
  enqueueSyncOperation,
  getLocalNfeRecord,
  getMeta,
  listLocalNfeRecords,
  listSyncQueue,
  openOfflineDb,
  putLocalNfeRecord,
  putManyLocalNfeRecords,
  removeSyncOperation,
  setMeta,
  type LocalNfeRecord,
} from "./db";

const USER_A = "00000000-0000-4000-8000-00000000000a";
const USER_B = "00000000-0000-4000-8000-00000000000b";

function nfeRecord(id: string, dueDate: string, userId = USER_A): LocalNfeRecord {
  return {
    id,
    user_id: userId,
    emission_date: "2025-01-01",
    due_date: dueDate,
    label: null,
    ch_nfe: null,
    photo_path: null,
    status: "active",
    returned_at: null,
    created_at: "2025-01-01T00:00:00Z",
    updated_at: "2025-01-01T00:00:00Z",
    syncStatus: "synced",
  };
}

beforeEach(async () => {
  await clearOfflineDb();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("openOfflineDb", () => {
  it("cria o banco v2 com as 5 stores, keyPaths e índices", async () => {
    const db = await openOfflineDb();
    expect(db.name).toBe(OFFLINE_DB_NAME);
    expect(db.version).toBe(OFFLINE_DB_VERSION);
    expect(OFFLINE_DB_VERSION).toBe(2);
    expect([...db.objectStoreNames].sort()).toEqual([...OFFLINE_STORES].sort());

    const tx = db.transaction([...OFFLINE_STORES], "readonly");
    expect(tx.objectStore("nfe_records").keyPath).toBe("id");
    expect([...tx.objectStore("nfe_records").indexNames]).toEqual(["by_due_date"]);
    expect(tx.objectStore("sync_queue").keyPath).toBe("id");
    expect([...tx.objectStore("sync_queue").indexNames].sort()).toEqual(["by_created_at", "by_seq"]);
    expect(tx.objectStore("sync_queue").index("by_seq").unique).toBe(true);
    expect(tx.objectStore("receiving_events").keyPath).toBe("id");
    expect([...tx.objectStore("receiving_events").indexNames]).toEqual(["by_event_date"]);
    expect(tx.objectStore("receipt_blobs").keyPath).toBe("receiptId");
    expect(tx.objectStore("meta").keyPath).toBe("key");
    await tx.done;
  });

  it("reaproveita a mesma conexão e reabre após fechar", async () => {
    const first = await openOfflineDb();
    expect(await openOfflineDb()).toBe(first);
    await closeOfflineDb();
    const reopened = await openOfflineDb();
    expect(reopened).not.toBe(first);
  });
});

describe("migração v1 → v2", () => {
  it("numera a fila existente por createdAt e marca NF-e antigas como synced", async () => {
    await closeOfflineDb();
    await deleteDB(OFFLINE_DB_NAME);

    // Banco exatamente como o D05 criava (v1).
    const v1 = await openDB(OFFLINE_DB_NAME, 1, {
      upgrade(db) {
        db.createObjectStore("nfe_records", { keyPath: "id" }).createIndex("by_due_date", "due_date");
        db.createObjectStore("sync_queue", { keyPath: "id" }).createIndex("by_created_at", "createdAt");
        db.createObjectStore("receiving_events", { keyPath: "id" }).createIndex("by_event_date", "event_date");
        db.createObjectStore("receipt_blobs", { keyPath: "receiptId" });
        db.createObjectStore("meta", { keyPath: "key" });
      },
    });
    await v1.put("sync_queue", { id: "late", entity: "nfe_records", operation: "update", payload: 2, createdAt: "2026-01-02T00:00:00Z", retryCount: 0 });
    await v1.put("sync_queue", { id: "early", entity: "nfe_records", operation: "update", payload: 1, createdAt: "2026-01-01T00:00:00Z", retryCount: 0 });
    const legacy: Record<string, unknown> = { ...nfeRecord("legacy", "2026-05-01") };
    delete legacy.syncStatus;
    await v1.put("nfe_records", legacy);
    v1.close();

    const queue = await listSyncQueue();
    expect(queue.map((op) => [op.id, op.seq])).toEqual([
      ["early", 1],
      ["late", 2],
    ]);
    expect((await getLocalNfeRecord("legacy"))?.syncStatus).toBe("synced");

    // Novas operações continuam a sequência.
    const next = await enqueueSyncOperation({ entity: "nfe_records", recordId: "x", operation: "create", payload: null });
    expect(next.seq).toBe(3);
  });
});

describe("meta", () => {
  it("retorna undefined para chave inexistente", async () => {
    expect(await getMeta("nada")).toBeUndefined();
  });

  it("grava, lê e sobrescreve valores JSON", async () => {
    await setMeta("guide_checklist", { "triplice-1": true });
    expect(await getMeta("guide_checklist")).toEqual({ "triplice-1": true });
    await setMeta("guide_checklist", {});
    expect(await getMeta("guide_checklist")).toEqual({});
  });
});

describe("sync_queue", () => {
  it("enfileira com id, seq, recordId, createdAt e retryCount = 0", async () => {
    const op = await enqueueSyncOperation({
      entity: "nfe_records",
      recordId: "r1",
      operation: "create",
      payload: { id: "r1" },
    });
    expect(op.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(op.seq).toBe(1);
    expect(op.recordId).toBe("r1");
    expect(op.retryCount).toBe(0);
    expect(Number.isNaN(Date.parse(op.createdAt))).toBe(false);
    expect(await listSyncQueue()).toEqual([op]);
  });

  it("FIFO estrito mesmo com várias operações no mesmo milissegundo", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-24T10:00:00.000Z"));
    const ops = [];
    for (let i = 0; i < 5; i++) {
      ops.push(await enqueueSyncOperation({ entity: "nfe_records", recordId: `r${i}`, operation: "create", payload: i }));
    }
    expect(new Set(ops.map((op) => op.createdAt)).size).toBe(1);
    expect((await listSyncQueue()).map((op) => op.recordId)).toEqual(["r0", "r1", "r2", "r3", "r4"]);
    expect(ops.map((op) => op.seq)).toEqual([1, 2, 3, 4, 5]);
  });

  it("enfileiramentos concorrentes recebem seq distintos", async () => {
    const ops = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        enqueueSyncOperation({ entity: "nfe_records", recordId: `c${i}`, operation: "create", payload: i }),
      ),
    );
    expect(new Set(ops.map((op) => op.seq)).size).toBe(10);
  });

  it("remove uma operação pelo id", async () => {
    const keep = await enqueueSyncOperation({ entity: "nfe_records", recordId: "a", operation: "create", payload: null });
    const drop = await enqueueSyncOperation({ entity: "nfe_records", recordId: "b", operation: "create", payload: null });
    await removeSyncOperation(drop.id);
    expect((await listSyncQueue()).map((op) => op.id)).toEqual([keep.id]);
  });
});

describe("nfe_records", () => {
  it("lista só as NF-e do usuário, ordenadas por vencimento", async () => {
    await putManyLocalNfeRecords([
      nfeRecord("b", "2026-06-01"),
      nfeRecord("a", "2026-03-01"),
      nfeRecord("other", "2026-01-01", USER_B),
    ]);
    expect((await listLocalNfeRecords(USER_A)).map((r) => r.id)).toEqual(["a", "b"]);
    expect((await listLocalNfeRecords(USER_B)).map((r) => r.id)).toEqual(["other"]);
  });

  it("grava, atualiza e apaga um registro com estado de sync", async () => {
    await putLocalNfeRecord({ ...nfeRecord("x", "2026-03-01"), syncStatus: "pending" });
    expect((await getLocalNfeRecord("x"))?.syncStatus).toBe("pending");
    await putLocalNfeRecord({ ...nfeRecord("x", "2026-03-01"), syncStatus: "error", syncError: "falhou" });
    expect(await getLocalNfeRecord("x")).toMatchObject({ syncStatus: "error", syncError: "falhou" });
    await deleteLocalNfeRecord("x");
    expect(await getLocalNfeRecord("x")).toBeUndefined();
  });
});

describe("clearOfflineDb", () => {
  it("esvazia todas as stores sem apagar a estrutura", async () => {
    const db = await openOfflineDb();
    await putLocalNfeRecord(nfeRecord("a", "2026-03-01"));
    await db.put("receipt_blobs", {
      receiptId: "r1",
      blob: new Blob(["pdf"], { type: "application/pdf" }),
      mimeType: "application/pdf",
      cachedAt: "2026-11-24T00:00:00Z",
    });
    await setMeta("last_sync", "2026-11-24T00:00:00Z");
    await enqueueSyncOperation({ entity: "receipts", recordId: "r1", operation: "create", payload: {} });

    await clearOfflineDb();

    for (const store of OFFLINE_STORES) {
      expect(await db.count(store), store).toBe(0);
    }
    expect([...db.objectStoreNames].sort()).toEqual([...OFFLINE_STORES].sort());
  });
});
