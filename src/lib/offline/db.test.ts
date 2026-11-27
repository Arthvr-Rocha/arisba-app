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
  deleteLocalReceipt,
  deleteReceiptBlob,
  getLocalAppointment,
  getLocalNfeRecord,
  getLocalReceipt,
  getReceiptBlob,
  listCachedReceiptIds,
  listLocalReceipts,
  putLocalReceipt,
  putLocalReceiptWithBlob,
  putReceiptBlob,
  replaceLocalReceipts,
  type LocalReceipt,
  getMeta,
  listCachedReceivingEvents,
  listLocalAppointments,
  listLocalNfeRecords,
  listSyncQueue,
  openOfflineDb,
  putLocalAppointment,
  putLocalNfeRecord,
  putManyLocalNfeRecords,
  removeSyncOperation,
  replaceCachedReceivingEvents,
  replaceLocalAppointments,
  setMeta,
  type LocalAppointment,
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
  it("cria o banco v5 com as 8 stores, keyPaths e índices", async () => {
    const db = await openOfflineDb();
    expect(db.name).toBe(OFFLINE_DB_NAME);
    expect(db.version).toBe(OFFLINE_DB_VERSION);
    expect(OFFLINE_DB_VERSION).toBe(5);
    expect(OFFLINE_STORES).toHaveLength(8);
    expect([...db.objectStoreNames].sort()).toEqual([...OFFLINE_STORES].sort());

    const tx = db.transaction([...OFFLINE_STORES], "readonly");
    expect(tx.objectStore("nfe_records").keyPath).toBe("id");
    expect([...tx.objectStore("nfe_records").indexNames]).toEqual(["by_due_date"]);
    expect(tx.objectStore("sync_queue").keyPath).toBe("id");
    expect([...tx.objectStore("sync_queue").indexNames].sort()).toEqual(["by_created_at", "by_seq"]);
    expect(tx.objectStore("sync_queue").index("by_seq").unique).toBe(true);
    expect(tx.objectStore("receiving_events").keyPath).toBe("id");
    expect([...tx.objectStore("receiving_events").indexNames]).toEqual(["by_event_date"]);
    expect(tx.objectStore("appointments").keyPath).toBe("id");
    expect([...tx.objectStore("appointments").indexNames]).toEqual(["by_scheduled_date"]);
    expect(tx.objectStore("receipts").keyPath).toBe("id");
    expect([...tx.objectStore("receipts").indexNames]).toEqual(["by_delivered_at"]);
    expect(tx.objectStore("receipt_blobs").keyPath).toBe("receiptId");
    expect(tx.objectStore("return_receipts").keyPath).toBe("id");
    expect([...tx.objectStore("return_receipts").indexNames]).toEqual(["by_issued_at"]);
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

describe("migração v1 → v5", () => {
  it("numera a fila existente por createdAt, marca NF-e antigas como synced e cria appointments, receipts e return_receipts", async () => {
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
    expect((await openOfflineDb()).objectStoreNames.contains("appointments")).toBe(true);
    expect((await openOfflineDb()).objectStoreNames.contains("receipts")).toBe(true);
    expect((await openOfflineDb()).objectStoreNames.contains("return_receipts")).toBe(true);
    expect((await openOfflineDb()).version).toBe(5);
  });
});

describe("compatibilidade com versão mais nova no aparelho", () => {
  it("abre sem erro quando o banco já está numa versão acima da do código (casca antiga offline)", async () => {
    await closeOfflineDb();
    // Simula um build futuro que migrou para v9 (mesmas stores + uma nova).
    const future = await openOfflineDb();
    future.close();
    await closeOfflineDb();
    const v9 = await openDB(OFFLINE_DB_NAME, 9, {
      upgrade(db) {
        db.createObjectStore("store_do_futuro", { keyPath: "id" });
      },
    });
    await v9.put("nfe_records", nfeRecord("kept", "2026-05-01"));
    v9.close();

    const db = await openOfflineDb();
    expect(db.version).toBe(9);
    expect((await listLocalNfeRecords(USER_A)).map((r) => r.id)).toEqual(["kept"]);
    await setMeta("ok", true);
    expect(await getMeta("ok")).toBe(true);

    // Volta ao estado normal para os próximos testes.
    await closeOfflineDb();
    await deleteDB(OFFLINE_DB_NAME);
  });
});

describe("receiving_events e appointments", () => {
  const event = {
    id: "ev-1",
    municipality: "Itabuna",
    location_name: "Parque de Exposições",
    address: "Av. Principal, s/n",
    event_date: "2026-12-10",
    start_time: "08:00:00",
    end_time: "12:00:00",
    notes: null,
    is_active: true,
    created_by: null,
    created_at: "x",
    updated_at: "x",
  };

  function appointment(id: string, scheduledDate: string, userId = USER_A): LocalAppointment {
    return {
      id,
      user_id: userId,
      destination_type: "fixed_unit",
      receiving_event_id: null,
      scheduled_date: scheduledDate,
      vol_lavaveis: 1,
      vol_nao_lavaveis: 0,
      vol_tampas_secundarias: 0,
      status: "scheduled",
      checked_in_at: null,
      checked_in_by: null,
      notes: null,
      created_at: "x",
      updated_at: "x",
      event: null,
    };
  }

  it("substitui o cache de RIs inteiro e lista por data", async () => {
    await replaceCachedReceivingEvents([{ ...event, id: "old", event_date: "2026-01-01" }]);
    await replaceCachedReceivingEvents([
      { ...event, id: "b", event_date: "2026-12-20" },
      { ...event, id: "a", event_date: "2026-12-10" },
    ]);
    expect((await listCachedReceivingEvents()).map((e) => e.id)).toEqual(["a", "b"]);
  });

  it("guarda só os agendamentos do usuário, ordenados por data", async () => {
    await replaceLocalAppointments(USER_A, [
      appointment("late", "2026-12-20"),
      appointment("early", "2026-12-01"),
      appointment("foreign", "2026-12-05", USER_B),
    ]);
    expect((await listLocalAppointments(USER_A)).map((a) => a.id)).toEqual(["early", "late"]);
    expect(await listLocalAppointments(USER_B)).toEqual([]);

    await putLocalAppointment({ ...appointment("early", "2026-12-01"), status: "cancelled" });
    expect((await getLocalAppointment("early"))?.status).toBe("cancelled");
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

describe("receipts e receipt_blobs", () => {
  function receipt(id: string, deliveredAt: string, userId = USER_A, createdAt = "2026-11-01T00:00:00Z"): LocalReceipt {
    return {
      id,
      user_id: userId,
      appointment_id: null,
      delivered_at: deliveredAt,
      storage_path: `${userId}/${id}.jpg`,
      mime_type: "image/jpeg",
      file_size_bytes: 1234,
      notes: null,
      created_at: createdAt,
    };
  }
  const pdf = () => new Blob(["%PDF-1.4"], { type: "application/pdf" });

  it("lista só do usuário, do mais recente ao mais antigo", async () => {
    await putLocalReceipt(receipt("old", "2026-01-10"));
    await putLocalReceipt(receipt("new", "2026-11-20"));
    await putLocalReceipt(receipt("same-day-later", "2026-11-20", USER_A, "2026-11-21T00:00:00Z"));
    await putLocalReceipt(receipt("foreign", "2026-11-25", USER_B));
    expect((await listLocalReceipts(USER_A)).map((r) => r.id)).toEqual(["same-day-later", "new", "old"]);
  });

  it("grava metadado + binário juntos e lista os ids salvos no aparelho", async () => {
    await putLocalReceiptWithBlob(receipt("r1", "2026-11-20"), pdf());
    expect(await getLocalReceipt("r1")).toBeDefined();
    const stored = await getReceiptBlob("r1");
    expect(stored?.mimeType).toBe("image/jpeg");
    expect(await stored?.blob.text()).toBe("%PDF-1.4");
    expect(await listCachedReceiptIds()).toEqual(["r1"]);
  });

  it("excluir o comprovante apaga também o binário", async () => {
    await putLocalReceiptWithBlob(receipt("r1", "2026-11-20"), pdf());
    await deleteLocalReceipt("r1");
    expect(await getLocalReceipt("r1")).toBeUndefined();
    expect(await getReceiptBlob("r1")).toBeUndefined();
  });

  it("replaceLocalReceipts troca a lista e remove binários de comprovantes excluídos no servidor", async () => {
    await putLocalReceiptWithBlob(receipt("kept", "2026-11-20"), pdf());
    await putLocalReceiptWithBlob(receipt("gone", "2026-11-19"), pdf());
    await replaceLocalReceipts(USER_A, [receipt("kept", "2026-11-20"), receipt("fresh", "2026-11-21"), receipt("x", "2026-11-22", USER_B)]);
    expect((await listLocalReceipts(USER_A)).map((r) => r.id)).toEqual(["fresh", "kept"]);
    expect(await listCachedReceiptIds()).toEqual(["kept"]);
  });

  it("putReceiptBlob / deleteReceiptBlob isolados", async () => {
    await putReceiptBlob("solo", pdf(), "application/pdf");
    expect((await getReceiptBlob("solo"))?.mimeType).toBe("application/pdf");
    await deleteReceiptBlob("solo");
    expect(await listCachedReceiptIds()).toEqual([]);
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
    await putLocalReceipt({
      id: "r1",
      user_id: USER_A,
      appointment_id: null,
      delivered_at: "2026-11-20",
      storage_path: `${USER_A}/r1.pdf`,
      mime_type: "application/pdf",
      file_size_bytes: 3,
      notes: null,
      created_at: "x",
    });

    await clearOfflineDb();

    for (const store of OFFLINE_STORES) {
      expect(await db.count(store), store).toBe(0);
    }
    expect([...db.objectStoreNames].sort()).toEqual([...OFFLINE_STORES].sort());
  });
});
