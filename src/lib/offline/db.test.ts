import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Tables } from "@/lib/database.types";
import {
  OFFLINE_DB_NAME,
  OFFLINE_DB_VERSION,
  OFFLINE_STORES,
  clearOfflineDb,
  closeOfflineDb,
  enqueueSyncOperation,
  getMeta,
  listSyncQueue,
  openOfflineDb,
  removeSyncOperation,
  setMeta,
} from "./db";

function nfeRecord(id: string, dueDate: string): Tables<"nfe_records"> {
  return {
    id,
    user_id: "00000000-0000-4000-8000-000000000001",
    emission_date: "2025-01-01",
    due_date: dueDate,
    label: null,
    ch_nfe: null,
    photo_path: null,
    status: "active",
    returned_at: null,
    created_at: "2025-01-01T00:00:00Z",
    updated_at: "2025-01-01T00:00:00Z",
  };
}

beforeEach(async () => {
  await clearOfflineDb();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("openOfflineDb", () => {
  it("cria o banco versionado com as 5 stores, keyPaths e índices", async () => {
    const db = await openOfflineDb();
    expect(db.name).toBe(OFFLINE_DB_NAME);
    expect(db.version).toBe(OFFLINE_DB_VERSION);
    expect([...db.objectStoreNames].sort()).toEqual([...OFFLINE_STORES].sort());

    const tx = db.transaction([...OFFLINE_STORES], "readonly");
    expect(tx.objectStore("nfe_records").keyPath).toBe("id");
    expect([...tx.objectStore("nfe_records").indexNames]).toEqual(["by_due_date"]);
    expect(tx.objectStore("sync_queue").keyPath).toBe("id");
    expect([...tx.objectStore("sync_queue").indexNames]).toEqual(["by_created_at"]);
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

  it("índice by_due_date ordena as NF-e por vencimento", async () => {
    const db = await openOfflineDb();
    await db.put("nfe_records", nfeRecord("b", "2026-06-01"));
    await db.put("nfe_records", nfeRecord("a", "2026-03-01"));
    const ordered = await db.getAllFromIndex("nfe_records", "by_due_date");
    expect(ordered.map((r) => r.id)).toEqual(["a", "b"]);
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
  it("enfileira com id, createdAt e retryCount = 0", async () => {
    const op = await enqueueSyncOperation({ entity: "nfe_records", operation: "insert", payload: { id: "x" } });
    expect(op.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(op.retryCount).toBe(0);
    expect(Number.isNaN(Date.parse(op.createdAt))).toBe(false);
    expect(await listSyncQueue()).toEqual([op]);
  });

  it("lista em ordem de criação (FIFO)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-24T10:00:02Z"));
    const second = await enqueueSyncOperation({ entity: "appointments", operation: "insert", payload: 2 });
    vi.setSystemTime(new Date("2026-11-24T10:00:01Z"));
    const first = await enqueueSyncOperation({ entity: "nfe_records", operation: "update", payload: 1 });
    vi.setSystemTime(new Date("2026-11-24T10:00:03Z"));
    const third = await enqueueSyncOperation({ entity: "receipts", operation: "delete", payload: 3 });

    expect((await listSyncQueue()).map((op) => op.id)).toEqual([first.id, second.id, third.id]);
  });

  it("remove uma operação pelo id", async () => {
    const keep = await enqueueSyncOperation({ entity: "nfe_records", operation: "insert", payload: null });
    const drop = await enqueueSyncOperation({ entity: "nfe_records", operation: "insert", payload: null });
    await removeSyncOperation(drop.id);
    expect((await listSyncQueue()).map((op) => op.id)).toEqual([keep.id]);
  });
});

describe("clearOfflineDb", () => {
  it("esvazia todas as stores sem apagar a estrutura", async () => {
    const db = await openOfflineDb();
    await db.put("nfe_records", nfeRecord("a", "2026-03-01"));
    await db.put("receipt_blobs", {
      receiptId: "r1",
      blob: new Blob(["pdf"], { type: "application/pdf" }),
      mimeType: "application/pdf",
      cachedAt: "2026-11-24T00:00:00Z",
    });
    await setMeta("last_sync", "2026-11-24T00:00:00Z");
    await enqueueSyncOperation({ entity: "receipts", operation: "insert", payload: {} });

    await clearOfflineDb();

    for (const store of OFFLINE_STORES) {
      expect(await db.count(store), store).toBe(0);
    }
    expect([...db.objectStoreNames].sort()).toEqual([...OFFLINE_STORES].sort());
  });
});
