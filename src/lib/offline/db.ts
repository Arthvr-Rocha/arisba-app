import {
  openDB,
  type DBSchema,
  type IDBPDatabase,
  type IDBPObjectStore,
  type StoreNames,
} from "idb";
import type { ReceivedLine } from "@/domain/receiving-groups";
import type { Json, Tables } from "@/lib/database.types";

/**
 * Banco local do app (IndexedDB), fonte das leituras offline do produtor.
 * Ao mudar stores/índices: suba OFFLINE_DB_VERSION e trate a migração no `upgrade`.
 *
 * v1 (D05): stores base.
 * v2 (D06): `sync_queue.seq` monotônico + índice `by_seq` (FIFO estrito) e
 *           `recordId`; `nfe_records` ganha `syncStatus`/`syncError`.
 * v3 (D07): store `appointments` (agendamentos do produtor + snapshot do RI).
 * v4 (D08): store `receipts` (metadados dos comprovantes; binários em `receipt_blobs`).
 * v5 (Fase 2 · ticket 05): store `return_receipts` (Comprovantes de Devolução
 *           emitidos pela ARISBA no Check-in; via do Produtor, abre sem internet).
 */
export const OFFLINE_DB_NAME = "arisba-offline";
export const OFFLINE_DB_VERSION = 5;

export type SyncEntity = "nfe_records" | "appointments" | "receipts" | "profiles";
export type SyncOperationType = "create" | "update" | "mark_returned" | "delete";

/** Mutação feita offline, aguardando envio ao Supabase (FIFO por `seq`). */
export interface SyncOperation {
  id: string;
  /** Sequência monotônica dentro da fila: define a ordem de envio. */
  seq: number;
  entity: SyncEntity;
  /** Id do registro afetado (permite achar/cancelar as operações de um registro). */
  recordId: string;
  operation: SyncOperationType;
  payload: Json;
  /** ISO 8601 (UTC), apenas informativo. */
  createdAt: string;
  retryCount: number;
}

export type LocalSyncStatus = "synced" | "pending" | "error";

/** NF-e como guardada no aparelho: linha do banco + estado de sincronização. */
export type LocalNfeRecord = Tables<"nfe_records"> & {
  syncStatus: LocalSyncStatus;
  syncError?: string;
};

/** Dados do RI guardados junto com o agendamento (para exibir offline). */
export type AppointmentEventSnapshot = Pick<
  Tables<"receiving_events">,
  "municipality" | "location_name" | "address" | "event_date" | "start_time" | "end_time"
>;

/** Agendamento como guardado no aparelho. `event` é null para Unidade Fixa ou RI indisponível. */
export type LocalAppointment = Tables<"appointments"> & {
  event: AppointmentEventSnapshot | null;
};

/** Comprovante de devolução como guardado no aparelho (linha de `public.receipts`). */
export type LocalReceipt = Tables<"receipts">;

/** Comprovante de Devolução (via do Produtor), como vem do servidor. */
export type LocalReturnReceipt = Omit<Tables<"return_receipts">, "items"> & { items: ReceivedLine[] };

export interface ReceiptBlobRecord {
  receiptId: string;
  blob: Blob;
  mimeType: string;
  cachedAt: string;
}

export interface MetaRecord {
  key: string;
  value: Json;
  updatedAt: string;
}

export interface ArisbaOfflineSchema extends DBSchema {
  nfe_records: {
    key: string;
    value: LocalNfeRecord;
    indexes: { by_due_date: string };
  };
  sync_queue: {
    key: string;
    value: SyncOperation;
    indexes: { by_created_at: string; by_seq: number };
  };
  receiving_events: {
    key: string;
    value: Tables<"receiving_events">;
    indexes: { by_event_date: string };
  };
  appointments: {
    key: string;
    value: LocalAppointment;
    indexes: { by_scheduled_date: string };
  };
  receipts: {
    key: string;
    value: LocalReceipt;
    indexes: { by_delivered_at: string };
  };
  receipt_blobs: {
    key: string;
    value: ReceiptBlobRecord;
  };
  return_receipts: {
    key: string;
    value: LocalReturnReceipt;
    indexes: { by_issued_at: string };
  };
  meta: {
    key: string;
    value: MetaRecord;
  };
}

export type OfflineDb = IDBPDatabase<ArisbaOfflineSchema>;
export type OfflineStoreName = StoreNames<ArisbaOfflineSchema>;
type SyncQueueStore = IDBPObjectStore<
  ArisbaOfflineSchema,
  ArrayLike<OfflineStoreName>,
  "sync_queue",
  "readwrite" | "versionchange"
>;

export const OFFLINE_STORES: readonly OfflineStoreName[] = [
  "nfe_records",
  "sync_queue",
  "receiving_events",
  "appointments",
  "receipts",
  "receipt_blobs",
  "return_receipts",
  "meta",
];

let dbPromise: Promise<OfflineDb> | null = null;

/** `true` quando o ambiente tem IndexedDB (falso em SSR e em alguns modos privados). */
export function isOfflineDbAvailable(): boolean {
  return typeof indexedDB !== "undefined";
}

const connectionHandlers = {
  blocking() {
    // Outra aba precisa de uma versão nova: libera a conexão.
    void closeOfflineDb();
  },
  terminated() {
    dbPromise = null;
  },
};

function isVersionError(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { name?: unknown }).name === "VersionError";
}

/**
 * Abre (uma vez por página) o banco versionado, migrando versões antigas.
 *
 * Se o aparelho já tem uma versão MAIS NOVA (ex.: uma tela de um build novo
 * migrou o banco e uma casca antiga em cache abriu offline), abre a versão
 * existente sem migrar: as versões só acrescentam stores/índices, então a
 * leitura das stores conhecidas continua válida.
 */
export function openOfflineDb(): Promise<OfflineDb> {
  if (!isOfflineDbAvailable()) return Promise.reject(new Error("IndexedDB indisponível neste navegador."));

  dbPromise ??= openVersionedDb()
    .catch((error: unknown) => {
      if (!isVersionError(error)) throw error;
      return openDB<ArisbaOfflineSchema>(OFFLINE_DB_NAME, undefined, connectionHandlers);
    })
    .catch((error: unknown) => {
      dbPromise = null;
      throw error;
    });

  return dbPromise;
}

function openVersionedDb(): Promise<OfflineDb> {
  return openDB<ArisbaOfflineSchema>(OFFLINE_DB_NAME, OFFLINE_DB_VERSION, {
    async upgrade(db, oldVersion, _newVersion, tx) {
      if (oldVersion < 1) {
        db.createObjectStore("nfe_records", { keyPath: "id" }).createIndex("by_due_date", "due_date");
        db.createObjectStore("sync_queue", { keyPath: "id" }).createIndex("by_created_at", "createdAt");
        db.createObjectStore("receiving_events", { keyPath: "id" }).createIndex("by_event_date", "event_date");
        db.createObjectStore("receipt_blobs", { keyPath: "receiptId" });
        db.createObjectStore("meta", { keyPath: "key" });
      }

      if (oldVersion < 2) {
        // FIFO estrito: numera a fila existente na ordem de criação.
        const queue = tx.objectStore("sync_queue");
        queue.createIndex("by_seq", "seq", { unique: true });
        let seq = 0;
        let cursor = await queue.index("by_created_at").openCursor();
        while (cursor) {
          const op = cursor.value as Partial<SyncOperation>;
          seq += 1;
          await cursor.update({ ...cursor.value, seq, recordId: op.recordId ?? "" });
          cursor = await cursor.continue();
        }

        // Registros da v1 (se houver) vieram do servidor.
        let nfeCursor = await tx.objectStore("nfe_records").openCursor();
        while (nfeCursor) {
          if (!nfeCursor.value.syncStatus) await nfeCursor.update({ ...nfeCursor.value, syncStatus: "synced" });
          nfeCursor = await nfeCursor.continue();
        }
      }

      if (oldVersion < 3) {
        db.createObjectStore("appointments", { keyPath: "id" }).createIndex("by_scheduled_date", "scheduled_date");
      }

      if (oldVersion < 4) {
        db.createObjectStore("receipts", { keyPath: "id" }).createIndex("by_delivered_at", "delivered_at");
      }

      if (oldVersion < 5) {
        db.createObjectStore("return_receipts", { keyPath: "id" }).createIndex("by_issued_at", "issued_at");
      }
    },
    ...connectionHandlers,
  });
}

/** Fecha a conexão atual (a próxima chamada reabre). */
export async function closeOfflineDb(): Promise<void> {
  const pending = dbPromise;
  dbPromise = null;
  if (pending) (await pending.catch(() => null))?.close();
}

// ---------------------------------------------------------------------------
// meta
// ---------------------------------------------------------------------------

export async function getMeta<T extends Json = Json>(key: string): Promise<T | undefined> {
  const db = await openOfflineDb();
  const record = await db.get("meta", key);
  return record?.value as T | undefined;
}

export async function setMeta(key: string, value: Json): Promise<void> {
  const db = await openOfflineDb();
  await db.put("meta", { key, value, updatedAt: new Date().toISOString() });
}

// ---------------------------------------------------------------------------
// sync_queue
// ---------------------------------------------------------------------------

export interface EnqueueSyncInput {
  entity: SyncEntity;
  recordId: string;
  operation: SyncOperationType;
  payload: Json;
}

/**
 * Adiciona à fila dentro de uma transação já aberta (para gravar registro e
 * operação de forma atômica). O `seq` é o maior existente + 1, lido na mesma
 * transação readwrite — sem colisão mesmo no mesmo milissegundo.
 */
export async function addToSyncQueue(store: SyncQueueStore, input: EnqueueSyncInput): Promise<SyncOperation> {
  const last = await store.index("by_seq").openCursor(null, "prev");
  const operation: SyncOperation = {
    id: crypto.randomUUID(),
    seq: (last?.value.seq ?? 0) + 1,
    entity: input.entity,
    recordId: input.recordId,
    operation: input.operation,
    payload: input.payload,
    createdAt: new Date().toISOString(),
    retryCount: 0,
  };
  await store.add(operation);
  return operation;
}

export async function enqueueSyncOperation(input: EnqueueSyncInput): Promise<SyncOperation> {
  const db = await openOfflineDb();
  const tx = db.transaction("sync_queue", "readwrite");
  const operation = await addToSyncQueue(tx.store, input);
  await tx.done;
  return operation;
}

/** Fila em ordem de envio (`seq` crescente). */
export async function listSyncQueue(): Promise<SyncOperation[]> {
  const db = await openOfflineDb();
  return db.getAllFromIndex("sync_queue", "by_seq");
}

export async function removeSyncOperation(id: string): Promise<void> {
  const db = await openOfflineDb();
  await db.delete("sync_queue", id);
}

export async function updateSyncOperation(operation: SyncOperation): Promise<void> {
  const db = await openOfflineDb();
  await db.put("sync_queue", operation);
}

// ---------------------------------------------------------------------------
// nfe_records
// ---------------------------------------------------------------------------

/** NF-e locais do usuário (filtra por dono como defesa extra, caso a limpeza de logout falhe). */
export async function listLocalNfeRecords(userId: string): Promise<LocalNfeRecord[]> {
  const db = await openOfflineDb();
  const records = await db.getAllFromIndex("nfe_records", "by_due_date");
  return records.filter((record) => record.user_id === userId);
}

export async function getLocalNfeRecord(id: string): Promise<LocalNfeRecord | undefined> {
  const db = await openOfflineDb();
  return db.get("nfe_records", id);
}

export async function putLocalNfeRecord(record: LocalNfeRecord): Promise<void> {
  const db = await openOfflineDb();
  await db.put("nfe_records", record);
}

export async function putManyLocalNfeRecords(records: readonly LocalNfeRecord[]): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction("nfe_records", "readwrite");
  await Promise.all([...records.map((record) => tx.store.put(record)), tx.done]);
}

export async function deleteLocalNfeRecord(id: string): Promise<void> {
  const db = await openOfflineDb();
  await db.delete("nfe_records", id);
}

// ---------------------------------------------------------------------------
// receiving_events (calendário de RIs, cache somente leitura)
// ---------------------------------------------------------------------------

/** Substitui todo o cache de RIs pela lista mais recente do servidor. */
export async function replaceCachedReceivingEvents(events: readonly Tables<"receiving_events">[]): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction("receiving_events", "readwrite");
  await tx.store.clear();
  await Promise.all([...events.map((event) => tx.store.put(event)), tx.done]);
}

/** RIs guardados, por data. */
export async function listCachedReceivingEvents(): Promise<Tables<"receiving_events">[]> {
  const db = await openOfflineDb();
  return db.getAllFromIndex("receiving_events", "by_event_date");
}

// ---------------------------------------------------------------------------
// appointments (agendamentos do produtor)
// ---------------------------------------------------------------------------

/** Substitui os agendamentos guardados do usuário (os de outros usuários são descartados). */
export async function replaceLocalAppointments(userId: string, rows: readonly LocalAppointment[]): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction("appointments", "readwrite");
  await tx.store.clear();
  await Promise.all([...rows.filter((row) => row.user_id === userId).map((row) => tx.store.put(row)), tx.done]);
}

export async function putLocalAppointment(row: LocalAppointment): Promise<void> {
  const db = await openOfflineDb();
  await db.put("appointments", row);
}

export async function getLocalAppointment(id: string): Promise<LocalAppointment | undefined> {
  const db = await openOfflineDb();
  return db.get("appointments", id);
}

/** Agendamentos do usuário, por data agendada. */
export async function listLocalAppointments(userId: string): Promise<LocalAppointment[]> {
  const db = await openOfflineDb();
  const rows = await db.getAllFromIndex("appointments", "by_scheduled_date");
  return rows.filter((row) => row.user_id === userId);
}

// ---------------------------------------------------------------------------
// receipts + receipt_blobs (carteira de comprovantes)
// ---------------------------------------------------------------------------

/**
 * Substitui os comprovantes guardados do usuário pela lista do servidor e
 * apaga, na mesma transação, os binários de comprovantes que não existem mais.
 */
export async function replaceLocalReceipts(userId: string, rows: readonly LocalReceipt[]): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction(["receipts", "receipt_blobs"], "readwrite");
  const receipts = tx.objectStore("receipts");
  const blobs = tx.objectStore("receipt_blobs");
  const keep = rows.filter((row) => row.user_id === userId);
  const keepIds = new Set(keep.map((row) => row.id));

  await receipts.clear();
  for (const row of keep) await receipts.put(row);
  for (const blobId of await blobs.getAllKeys()) {
    if (!keepIds.has(blobId)) await blobs.delete(blobId);
  }
  await tx.done;
}

export async function putLocalReceipt(row: LocalReceipt): Promise<void> {
  const db = await openOfflineDb();
  await db.put("receipts", row);
}

/** Grava metadado e binário juntos (comprovante recém-enviado já abre offline). */
export async function putLocalReceiptWithBlob(row: LocalReceipt, blob: Blob): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction(["receipts", "receipt_blobs"], "readwrite");
  await tx.objectStore("receipts").put(row);
  await tx
    .objectStore("receipt_blobs")
    .put({ receiptId: row.id, blob, mimeType: row.mime_type, cachedAt: new Date().toISOString() });
  await tx.done;
}

export async function getLocalReceipt(id: string): Promise<LocalReceipt | undefined> {
  const db = await openOfflineDb();
  return db.get("receipts", id);
}

/** Remove o comprovante e o binário dele na mesma transação. */
export async function deleteLocalReceipt(id: string): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction(["receipts", "receipt_blobs"], "readwrite");
  await tx.objectStore("receipts").delete(id);
  await tx.objectStore("receipt_blobs").delete(id);
  await tx.done;
}

/** Comprovantes do usuário, do mais recente ao mais antigo (data de entrega, depois criação). */
export async function listLocalReceipts(userId: string): Promise<LocalReceipt[]> {
  const db = await openOfflineDb();
  const rows = await db.getAll("receipts");
  return rows
    .filter((row) => row.user_id === userId)
    .sort((a, b) => b.delivered_at.localeCompare(a.delivered_at) || b.created_at.localeCompare(a.created_at));
}

export async function putReceiptBlob(receiptId: string, blob: Blob, mimeType: string): Promise<void> {
  const db = await openOfflineDb();
  await db.put("receipt_blobs", { receiptId, blob, mimeType, cachedAt: new Date().toISOString() });
}

export async function getReceiptBlob(receiptId: string): Promise<ReceiptBlobRecord | undefined> {
  const db = await openOfflineDb();
  return db.get("receipt_blobs", receiptId);
}

export async function deleteReceiptBlob(receiptId: string): Promise<void> {
  const db = await openOfflineDb();
  await db.delete("receipt_blobs", receiptId);
}

/** Ids dos comprovantes cujo arquivo já está salvo no aparelho (abre em modo avião). */
export async function listCachedReceiptIds(): Promise<string[]> {
  const db = await openOfflineDb();
  return db.getAllKeys("receipt_blobs");
}

// ---------------------------------------------------------------------------
// return_receipts (Comprovantes de Devolução emitidos pela ARISBA)
// ---------------------------------------------------------------------------

/** Substitui os Comprovantes de Devolução guardados pela lista do servidor (só os do usuário). */
export async function replaceLocalReturnReceipts(userId: string, rows: readonly LocalReturnReceipt[]): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction("return_receipts", "readwrite");
  await tx.store.clear();
  for (const row of rows) if (row.user_id === userId) await tx.store.put(row);
  await tx.done;
}

/** Comprovantes de Devolução do usuário, do mais recente ao mais antigo. */
export async function listLocalReturnReceipts(userId: string): Promise<LocalReturnReceipt[]> {
  const db = await openOfflineDb();
  const rows = await db.getAll("return_receipts");
  return rows.filter((row) => row.user_id === userId).sort((a, b) => b.issued_at.localeCompare(a.issued_at));
}

export async function getLocalReturnReceipt(id: string): Promise<LocalReturnReceipt | undefined> {
  const db = await openOfflineDb();
  return db.get("return_receipts", id);
}

// ---------------------------------------------------------------------------
// logout
// ---------------------------------------------------------------------------

/** Apaga todos os dados locais (usar no logout para não vazar dados entre usuários). */
export async function clearOfflineDb(): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction([...OFFLINE_STORES], "readwrite");
  await Promise.all([...OFFLINE_STORES.map((store) => tx.objectStore(store).clear()), tx.done]);
}
