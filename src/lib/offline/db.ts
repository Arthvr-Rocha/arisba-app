import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { Json, Tables } from "@/lib/database.types";

/**
 * Banco local do app (IndexedDB), fonte das leituras offline do produtor.
 * Ao mudar stores/índices: suba OFFLINE_DB_VERSION e trate a migração no `upgrade`.
 */
export const OFFLINE_DB_NAME = "arisba-offline";
export const OFFLINE_DB_VERSION = 1;

export type SyncEntity = "nfe_records" | "appointments" | "receipts" | "profiles";
export type SyncOperationType = "insert" | "update" | "delete";

/** Mutação feita offline, aguardando envio ao Supabase (FIFO por `createdAt`). */
export interface SyncOperation {
  id: string;
  entity: SyncEntity;
  operation: SyncOperationType;
  payload: Json;
  /** ISO 8601 (UTC) — ordena a fila. */
  createdAt: string;
  retryCount: number;
}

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
    value: Tables<"nfe_records">;
    indexes: { by_due_date: string };
  };
  sync_queue: {
    key: string;
    value: SyncOperation;
    indexes: { by_created_at: string };
  };
  receiving_events: {
    key: string;
    value: Tables<"receiving_events">;
    indexes: { by_event_date: string };
  };
  receipt_blobs: {
    key: string;
    value: ReceiptBlobRecord;
  };
  meta: {
    key: string;
    value: MetaRecord;
  };
}

export type OfflineDb = IDBPDatabase<ArisbaOfflineSchema>;
export type OfflineStoreName = "nfe_records" | "sync_queue" | "receiving_events" | "receipt_blobs" | "meta";

export const OFFLINE_STORES: readonly OfflineStoreName[] = [
  "nfe_records",
  "sync_queue",
  "receiving_events",
  "receipt_blobs",
  "meta",
];

let dbPromise: Promise<OfflineDb> | null = null;

/** `true` quando o ambiente tem IndexedDB (falso em SSR e em alguns modos privados). */
export function isOfflineDbAvailable(): boolean {
  return typeof indexedDB !== "undefined";
}

/** Abre (uma vez por página) o banco versionado. */
export function openOfflineDb(): Promise<OfflineDb> {
  if (!isOfflineDbAvailable()) return Promise.reject(new Error("IndexedDB indisponível neste navegador."));

  dbPromise ??= openDB<ArisbaOfflineSchema>(OFFLINE_DB_NAME, OFFLINE_DB_VERSION, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        db.createObjectStore("nfe_records", { keyPath: "id" }).createIndex("by_due_date", "due_date");
        db.createObjectStore("sync_queue", { keyPath: "id" }).createIndex("by_created_at", "createdAt");
        db.createObjectStore("receiving_events", { keyPath: "id" }).createIndex("by_event_date", "event_date");
        db.createObjectStore("receipt_blobs", { keyPath: "receiptId" });
        db.createObjectStore("meta", { keyPath: "key" });
      }
    },
    blocking() {
      // Outra aba precisa de uma versão nova: libera a conexão.
      void closeOfflineDb();
    },
    terminated() {
      dbPromise = null;
    },
  }).catch((error: unknown) => {
    dbPromise = null;
    throw error;
  });

  return dbPromise;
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
  operation: SyncOperationType;
  payload: Json;
}

export async function enqueueSyncOperation(input: EnqueueSyncInput): Promise<SyncOperation> {
  const db = await openOfflineDb();
  const operation: SyncOperation = {
    id: crypto.randomUUID(),
    entity: input.entity,
    operation: input.operation,
    payload: input.payload,
    createdAt: new Date().toISOString(),
    retryCount: 0,
  };
  await db.add("sync_queue", operation);
  return operation;
}

/** Fila em ordem de criação (mais antiga primeiro). */
export async function listSyncQueue(): Promise<SyncOperation[]> {
  const db = await openOfflineDb();
  return db.getAllFromIndex("sync_queue", "by_created_at");
}

export async function removeSyncOperation(id: string): Promise<void> {
  const db = await openOfflineDb();
  await db.delete("sync_queue", id);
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
