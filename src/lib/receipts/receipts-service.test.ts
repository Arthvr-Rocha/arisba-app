import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { RECEIPT_MAX_BYTES } from "@/domain/receipts";
import {
  clearOfflineDb,
  getLocalReceipt,
  getReceiptBlob,
  listCachedReceiptIds,
  listLocalReturnReceipts,
  replaceLocalAppointments,
  type LocalAppointment,
  type LocalReceipt,
  type LocalReturnReceipt,
} from "@/lib/offline/db";
import type { RemoteFailureKind, RemoteResult } from "@/lib/offline/nfe-repository";
import type { PreparedReceiptFile } from "./image-compression";
import { classifyStorageError, type ReceiptInsertPayload, type ReceiptsRemoteRepository } from "./receipts-repository";
import { RECEIPT_MESSAGES, ReceiptsService } from "./receipts-service";

const USER = "00000000-0000-4000-8000-0000000000aa";
const OTHER_USER = "00000000-0000-4000-8000-0000000000bb";
const NOW = new Date("2026-11-25T15:00:00Z");
const TODAY = "2026-11-25";
const MY_APPOINTMENT = "3f2b8c1e-9a4d-4e6b-8c2a-1d5e7f9a0b3c";
const FOREIGN_APPOINTMENT = "6a1d2c3b-4e5f-4a7b-9c8d-0e1f2a3b4c5d";

function photo(content = "jpeg-bytes"): PreparedReceiptFile {
  const blob = new Blob([content], { type: "image/jpeg" });
  return { blob, mimeType: "image/jpeg", sizeBytes: blob.size, compressed: true };
}

/** Servidor em memória: Storage + tabela, imitando as regras do RLS (pasta e dono). */
class FakeReceiptsRemote implements ReceiptsRemoteRepository {
  files = new Map<string, Blob>();
  rows = new Map<string, LocalReceipt>();
  /** Comprovantes de Devolução (o RLS só devolve os do próprio usuário). */
  issued: LocalReturnReceipt[] = [];
  /** Só a lista de Comprovantes de Devolução falha (o resto responde). */
  issuedOffline = false;
  calls: string[] = [];
  offline = false;
  failInsert: RemoteFailureKind | null = null;
  failUpload: RemoteFailureKind | null = null;

  constructor(private readonly userId: string) {}

  private down<T>(): RemoteResult<T> | null {
    return this.offline ? { ok: false, kind: "retryable", message: "Failed to fetch" } : null;
  }

  async listMyReceipts(userId: string): Promise<RemoteResult<LocalReceipt[]>> {
    this.calls.push("list");
    return this.down() ?? { ok: true, data: [...this.rows.values()].filter((row) => row.user_id === userId) };
  }

  async listMyReturnReceipts(userId: string): Promise<RemoteResult<LocalReturnReceipt[]>> {
    this.calls.push("list-issued");
    if (this.issuedOffline) return { ok: false, kind: "retryable", message: "Failed to fetch" };
    return this.down() ?? { ok: true, data: this.issued.filter((row) => row.user_id === userId) };
  }

  async uploadFile(path: string, blob: Blob): Promise<RemoteResult> {
    this.calls.push(`upload:${path}`);
    const down = this.down<undefined>();
    if (down) return down;
    if (this.failUpload) return { ok: false, kind: this.failUpload, message: "upload" };
    if (!path.startsWith(`${this.userId}/`)) return { ok: false, kind: "rejected", message: "RLS storage" };
    if (this.files.has(path)) return { ok: false, kind: "conflict", message: "exists" };
    this.files.set(path, blob);
    return { ok: true, data: undefined };
  }

  async insertReceipt(payload: ReceiptInsertPayload): Promise<RemoteResult<LocalReceipt>> {
    this.calls.push(`insert:${payload.id}`);
    const down = this.down<LocalReceipt>();
    if (down) return down;
    if (this.failInsert) return { ok: false, kind: this.failInsert, message: "insert" };
    if (payload.storage_path.split("/")[0] !== payload.user_id) {
      return { ok: false, kind: "rejected", message: "RLS receipts" };
    }
    const row: LocalReceipt = {
      id: payload.id ?? "",
      user_id: payload.user_id,
      appointment_id: payload.appointment_id ?? null,
      delivered_at: payload.delivered_at,
      storage_path: payload.storage_path,
      mime_type: payload.mime_type,
      file_size_bytes: payload.file_size_bytes,
      notes: payload.notes ?? null,
      created_at: "2026-11-25T15:00:01Z",
    };
    this.rows.set(row.id, row);
    return { ok: true, data: row };
  }

  async downloadFile(path: string): Promise<RemoteResult<Blob>> {
    this.calls.push(`download:${path}`);
    const down = this.down<Blob>();
    if (down) return down;
    const file = this.files.get(path);
    return file ? { ok: true, data: file } : { ok: false, kind: "rejected", message: "not found" };
  }

  async removeFile(path: string): Promise<RemoteResult> {
    this.calls.push(`remove:${path}`);
    const down = this.down<undefined>();
    if (down) return down;
    this.files.delete(path);
    return { ok: true, data: undefined };
  }

  async deleteReceipt(id: string): Promise<RemoteResult<boolean>> {
    this.calls.push(`delete:${id}`);
    const down = this.down<boolean>();
    if (down) return down;
    return { ok: true, data: this.rows.delete(id) };
  }
}

function appointment(id: string, userId = USER): LocalAppointment {
  return {
    id,
    user_id: userId,
    destination_type: "fixed_unit",
    receiving_event_id: null,
    scheduled_date: "2026-11-20",
    vol_lavaveis: 5,
    vol_nao_lavaveis: 0,
    vol_tampas_secundarias: 0,
    status: "checked_in",
    checked_in_at: null,
    checked_in_by: null,
    notes: null,
    created_at: "x",
    updated_at: "x",
    event: null,
  };
}

let remote: FakeReceiptsRemote;
let service: ReceiptsService;

beforeEach(async () => {
  await clearOfflineDb();
  remote = new FakeReceiptsRemote(USER);
  service = new ReceiptsService(remote, { now: () => NOW });
});

async function createOk(input: { deliveredAt?: string; appointmentId?: string; notes?: string } = {}, file = photo()) {
  const result = await service.createReceipt(USER, { deliveredAt: TODAY, ...input }, file);
  if (!result.ok) throw new Error(`createReceipt falhou: ${JSON.stringify(result)}`);
  return result.data;
}

describe("createReceipt", () => {
  it("envia para <userId>/<id>.jpg, registra e já guarda metadado + arquivo no aparelho", async () => {
    const receipt = await createOk({ notes: "  RI Itabuna  " });
    expect(receipt.storage_path).toBe(`${USER}/${receipt.id}.jpg`);
    expect(receipt.storage_path.startsWith("receipts/")).toBe(false);
    expect(receipt).toMatchObject({ delivered_at: TODAY, mime_type: "image/jpeg", notes: "RI Itabuna" });
    expect(remote.calls).toEqual([`upload:${receipt.storage_path}`, `insert:${receipt.id}`]);

    expect(await getLocalReceipt(receipt.id)).toEqual(receipt);
    expect(await (await getReceiptBlob(receipt.id))?.blob.text()).toBe("jpeg-bytes");
  });

  it("valida antes de enviar: data futura, sem arquivo e arquivo acima de 10 MB", async () => {
    const future = await service.createReceipt(USER, { deliveredAt: "2026-11-26" }, photo());
    expect(future).toMatchObject({ ok: false, fieldErrors: { deliveredAt: expect.any(String) } });

    const noFile = await service.createReceipt(USER, { deliveredAt: TODAY }, null);
    expect(noFile).toMatchObject({ ok: false, fieldErrors: { file: expect.any(String) } });

    const huge = new Blob([new Uint8Array(RECEIPT_MAX_BYTES + 1)], { type: "application/pdf" });
    const tooLarge = await service.createReceipt(
      USER,
      { deliveredAt: TODAY },
      { blob: huge, mimeType: "application/pdf", sizeBytes: huge.size, compressed: false },
    );
    expect(tooLarge).toMatchObject({ ok: false, fieldErrors: { file: expect.stringMatching(/10 MB/) } });
    expect(remote.calls).toEqual([]);
  });

  it("vincula a um agendamento do próprio produtor; recusa agendamento desconhecido", async () => {
    await replaceLocalAppointments(USER, [appointment(MY_APPOINTMENT), appointment(FOREIGN_APPOINTMENT, OTHER_USER)]);
    expect((await createOk({ appointmentId: MY_APPOINTMENT })).appointment_id).toBe(MY_APPOINTMENT);

    const foreign = await service.createReceipt(USER, { deliveredAt: TODAY, appointmentId: FOREIGN_APPOINTMENT }, photo());
    expect(foreign).toMatchObject({ ok: false, message: RECEIPT_MESSAGES.appointmentNotFound });
  });

  it("falha no INSERT depois do upload remove o arquivo órfão do Storage", async () => {
    remote.failInsert = "rejected";
    const result = await service.createReceipt(USER, { deliveredAt: TODAY }, photo());
    expect(result).toMatchObject({ ok: false, message: RECEIPT_MESSAGES.insertRejected });
    const uploaded = remote.calls.find((call) => call.startsWith("upload:"))?.slice("upload:".length);
    expect(remote.calls).toContain(`remove:${uploaded}`);
    expect(remote.files.size).toBe(0);
    expect(await listCachedReceiptIds()).toEqual([]);
  });

  it("sem internet: mensagem clara e nada gravado", async () => {
    remote.offline = true;
    const result = await service.createReceipt(USER, { deliveredAt: TODAY }, photo());
    expect(result).toMatchObject({ ok: false, message: RECEIPT_MESSAGES.offline });
    expect(await service.listReceipts(USER)).toEqual([]);
  });

  it("upload recusado pelo servidor", async () => {
    remote.failUpload = "rejected";
    const result = await service.createReceipt(USER, { deliveredAt: TODAY }, photo());
    expect(result).toMatchObject({ ok: false, message: RECEIPT_MESSAGES.uploadRejected });
    expect(remote.calls.some((call) => call.startsWith("insert:"))).toBe(false);
  });
});

describe("leitura offline e cache de arquivos", () => {
  it("comprovante recém-enviado abre sem internet direto do aparelho", async () => {
    const receipt = await createOk();
    remote.offline = true;
    const opened = await service.openReceipt(receipt.id);
    expect(opened).toMatchObject({ ok: true, data: { fromDevice: true, mimeType: "image/jpeg" } });
    expect(remote.calls.some((call) => call.startsWith("download:"))).toBe(false);
  });

  it("sem arquivo no aparelho: baixa com internet e guarda; sem internet, avisa", async () => {
    const receipt = await createOk();
    // Simula outro aparelho: só o metadado veio pelo refresh.
    await clearOfflineDb();
    await service.refresh(USER);
    expect(await listCachedReceiptIds()).toEqual([]);

    remote.offline = true;
    expect(await service.openReceipt(receipt.id)).toMatchObject({ ok: false, message: RECEIPT_MESSAGES.offlineNotSaved });

    remote.offline = false;
    const opened = await service.openReceipt(receipt.id);
    expect(opened).toMatchObject({ ok: true, data: { fromDevice: false } });
    expect(await listCachedReceiptIds()).toEqual([receipt.id]);

    remote.offline = true;
    expect(await service.openReceipt(receipt.id)).toMatchObject({ ok: true, data: { fromDevice: true } });
  });

  it("saveToDevice e prefetchMissingBlobs guardam os arquivos que faltam", async () => {
    const a = await createOk({ deliveredAt: "2026-11-20" });
    const b = await createOk({ deliveredAt: "2026-11-21" });
    await clearOfflineDb();
    await service.refresh(USER);

    expect(await service.saveToDevice(a.id)).toEqual({ ok: true, data: null });
    expect(await service.prefetchMissingBlobs(USER)).toBe(1);
    expect((await listCachedReceiptIds()).sort()).toEqual([a.id, b.id].sort());
  });

  it("refresh remove do aparelho (inclusive o arquivo) comprovantes excluídos no servidor", async () => {
    const kept = await createOk({ deliveredAt: "2026-11-20" });
    const gone = await createOk({ deliveredAt: "2026-11-21" });
    remote.rows.delete(gone.id);

    expect(await service.refresh(USER)).toEqual({ ok: true, offline: false });
    expect((await service.listReceipts(USER)).map((r) => r.id)).toEqual([kept.id]);
    expect(await listCachedReceiptIds()).toEqual([kept.id]);
  });

  it("refresh sem internet mantém o que está no aparelho", async () => {
    const receipt = await createOk();
    remote.offline = true;
    expect(await service.refresh(USER)).toEqual({ ok: false, offline: true });
    expect((await service.listReceipts(USER)).map((r) => r.id)).toEqual([receipt.id]);
  });
});

/** Comprovante de Devolução de teste (números gerados, sem dados reais). */
function issuedReceipt(overrides: Partial<LocalReturnReceipt> = {}): LocalReturnReceipt {
  return {
    id: "rr-1",
    appointment_id: MY_APPOINTMENT,
    user_id: USER,
    receipt_year: 2026,
    receipt_seq: 1,
    receipt_number: "ARISBA-2026-000001",
    verification_code: "ABCDE-FGHJK-MNPQR-STVWX-YZ0123",
    status: "valid",
    issued_at: "2026-11-24T13:45:00Z",
    issued_by: "op",
    issued_by_name: "Encarregado Teste",
    producer_name: "Produtor Teste",
    producer_municipality: "Itabuna",
    producer_cpf_cnpj: "52998224725",
    destination_type: "receiving_event",
    location_name: "Parque de Exposições",
    location_municipality: "Itabuna",
    location_address: "Av. Principal, s/n",
    scheduled_date: "2026-11-24",
    items: [
      { group: "lavavel_nao_contaminada", material: "pead", volume: "1", quantity: 63 },
      { group: "nao_lavavel_contaminada", material: "plastico_flexivel", kg: 2 },
    ],
    carrier_name: null,
    carrier_document: null,
    notes: null,
    cancelled_at: null,
    cancelled_by: null,
    cancelled_by_name: null,
    received_signature: "M10 10 L80 60 L150 20",
    delivered_signature: "M30 150 L120 100 L210 160",
    ...overrides,
  };
}

describe("Comprovantes de Devolução na Carteira (ticket 05)", () => {
  it("refresh guarda os Comprovantes de Devolução do Produtor no aparelho; depois lê sem internet", async () => {
    remote.issued = [issuedReceipt(), issuedReceipt({ id: "rr-2", receipt_number: "ARISBA-2026-000002", issued_at: "2026-11-25T12:00:00Z" })];
    expect(await service.refresh(USER)).toEqual({ ok: true, offline: false });

    remote.offline = true;
    expect(await service.refresh(USER)).toEqual({ ok: false, offline: true });
    expect((await service.listReturnReceipts(USER)).map((r) => r.receipt_number)).toEqual([
      "ARISBA-2026-000002",
      "ARISBA-2026-000001",
    ]);
  });

  it("nunca guarda Comprovante de outro usuário", async () => {
    remote.issued = [issuedReceipt(), issuedReceipt({ id: "alheio", user_id: OTHER_USER })];
    await service.refresh(USER);
    expect((await listLocalReturnReceipts(USER)).map((r) => r.id)).toEqual(["rr-1"]);
    expect(await listLocalReturnReceipts(OTHER_USER)).toEqual([]);
  });

  it("cancelado pela ARISBA continua na Carteira, marcado como cancelado", async () => {
    remote.issued = [issuedReceipt()];
    await service.refresh(USER);
    remote.issued = [issuedReceipt({ status: "cancelled", cancelled_at: "2026-11-25T10:00:00Z", cancelled_by_name: "Gerente Teste" })];
    await service.refresh(USER);
    const [stored] = await service.listReturnReceipts(USER);
    expect(stored?.status).toBe("cancelled");
    expect(stored?.cancelled_by_name).toBe("Gerente Teste");
  });

  it("falha só na lista dos emitidos: mantém os emitidos do aparelho e atualiza os anexados", async () => {
    remote.issued = [issuedReceipt()];
    await service.refresh(USER);
    remote.issuedOffline = true;
    remote.issued = [];
    expect(await service.refresh(USER)).toEqual({ ok: false, offline: true });
    expect((await service.listReturnReceipts(USER)).map((r) => r.id)).toEqual(["rr-1"]);
  });

  it("sair da conta apaga os Comprovantes de Devolução do aparelho", async () => {
    remote.issued = [issuedReceipt()];
    await service.refresh(USER);
    expect(await service.listReturnReceipts(USER)).toHaveLength(1);
    await clearOfflineDb();
    expect(await service.listReturnReceipts(USER)).toEqual([]);
  });
});

describe("deleteReceipt", () => {
  it("apaga linha, arquivo no Storage e dados do aparelho", async () => {
    const receipt = await createOk();
    expect(await service.deleteReceipt(receipt.id)).toEqual({ ok: true, data: null });
    expect(remote.rows.has(receipt.id)).toBe(false);
    expect(remote.files.has(receipt.storage_path)).toBe(false);
    expect(await getLocalReceipt(receipt.id)).toBeUndefined();
    expect(await getReceiptBlob(receipt.id)).toBeUndefined();
  });

  it("sem internet não apaga nada", async () => {
    const receipt = await createOk();
    remote.offline = true;
    expect(await service.deleteReceipt(receipt.id)).toMatchObject({ ok: false, message: RECEIPT_MESSAGES.offline });
    expect(await getLocalReceipt(receipt.id)).toBeDefined();
    expect(await getReceiptBlob(receipt.id)).toBeDefined();
  });

  it("já excluído no servidor: limpa o aparelho mesmo assim", async () => {
    const receipt = await createOk();
    remote.rows.delete(receipt.id);
    expect(await service.deleteReceipt(receipt.id)).toEqual({ ok: true, data: null });
    expect(await getLocalReceipt(receipt.id)).toBeUndefined();
  });
});

describe("classifyStorageError", () => {
  it.each([
    [{ name: "StorageUnknownError", message: "Failed to fetch" }, "retryable"],
    [new TypeError("Failed to fetch"), "retryable"],
    [{ name: "StorageApiError", message: "Internal", status: 500, statusCode: "500" }, "retryable"],
    [{ name: "StorageApiError", message: "jwt expired", status: 401, statusCode: "401" }, "retryable"],
    [{ name: "StorageApiError", message: "The resource already exists", status: 409, statusCode: "409" }, "conflict"],
    [{ name: "StorageApiError", message: "new row violates row-level security policy", status: 403, statusCode: "403" }, "rejected"],
    [{ name: "StorageApiError", message: "Object not found", status: 404, statusCode: "404" }, "rejected"],
  ] as const)("%j → %s", (error, expected) => {
    expect(classifyStorageError(error)).toBe(expected);
  });
});
