import { todayInBahia } from "@/domain/deadlines";
import { receiptStoragePath, validateReceiptFile } from "@/domain/receipts";
import { buildCreateReceiptSchema, type CreateReceiptInput } from "@/domain/schemas";
import {
  deleteLocalReceipt,
  getLocalReceipt,
  getReceiptBlob,
  listCachedReceiptIds,
  listLocalAppointments,
  listLocalReceipts,
  listLocalReturnReceipts,
  putLocalReceiptWithBlob,
  putReceiptBlob,
  replaceLocalReceipts,
  replaceLocalReturnReceipts,
  type LocalReceipt,
  type LocalReturnReceipt,
} from "@/lib/offline/db";
import type { PreparedReceiptFile } from "./image-compression";
import { FILE_MESSAGES } from "./image-compression";
import type { ReceiptsRemoteRepository } from "./receipts-repository";

export const RECEIPT_MESSAGES = {
  offline: "Sem internet agora. Guardar e excluir comprovantes precisam de conexão.",
  offlineNotSaved:
    "Sem internet e este comprovante ainda não está salvo no aparelho. Com internet, toque em “Salvar no aparelho”.",
  uploadRejected: "O servidor não aceitou o arquivo. Confira se é foto ou PDF de até 10 MB e tente de novo.",
  insertRejected: "Não foi possível registrar o comprovante. Tente de novo.",
  appointmentNotFound: "Agendamento não encontrado no aparelho. Escolha outro ou deixe sem vínculo.",
  notFound: "Este comprovante não foi encontrado. Atualize a lista.",
  fileMissing: "O arquivo deste comprovante não foi encontrado no servidor.",
  generic: "Não foi possível concluir agora. Tente novamente em instantes.",
} as const;

export type ReceiptFormField = "deliveredAt" | "appointmentId" | "notes" | "file";

export type ReceiptActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; message: string; fieldErrors: Partial<Record<ReceiptFormField, string>> };

export interface OpenedReceipt {
  blob: Blob;
  mimeType: string;
  /** Já estava salvo no aparelho (abriu sem internet). */
  fromDevice: boolean;
}

function fail(
  message: string,
  fieldErrors: Partial<Record<ReceiptFormField, string>> = {},
): { ok: false; message: string; fieldErrors: Partial<Record<ReceiptFormField, string>> } {
  return { ok: false, message, fieldErrors };
}

/**
 * Carteira de comprovantes: leitura 100% offline (metadados em `receipts`,
 * arquivos em `receipt_blobs`), escrita online (upload + registro no Supabase).
 */
export class ReceiptsService {
  constructor(
    private readonly repository: ReceiptsRemoteRepository,
    private readonly options: { now?: () => Date } = {},
  ) {}

  today(): string {
    return todayInBahia(this.options.now?.() ?? new Date());
  }

  listReceipts(userId: string): Promise<LocalReceipt[]> {
    return listLocalReceipts(userId);
  }

  listCachedIds(): Promise<string[]> {
    return listCachedReceiptIds();
  }

  /** Comprovantes de Devolução emitidos pela ARISBA (do aparelho, abre sem internet). */
  listReturnReceipts(userId: string): Promise<LocalReturnReceipt[]> {
    return listLocalReturnReceipts(userId);
  }

  /**
   * Atualiza do servidor os Comprovantes Anexados e os de Devolução; apaga
   * localmente (inclusive o arquivo) o que foi excluído lá. Cada lista só é
   * trocada se a sua leitura deu certo: sem rede, o aparelho mantém o que tem.
   */
  async refresh(userId: string): Promise<{ ok: boolean; offline: boolean }> {
    const [attached, issued] = await Promise.all([
      this.repository.listMyReceipts(userId),
      this.repository.listMyReturnReceipts(userId),
    ]);
    if (attached.ok) await replaceLocalReceipts(userId, attached.data);
    if (issued.ok) await replaceLocalReturnReceipts(userId, issued.data);
    const failures = [attached, issued].filter((result) => !result.ok);
    return {
      ok: failures.length === 0,
      offline: failures.some((result) => !result.ok && result.kind === "retryable"),
    };
  }

  /** Baixa em segundo plano os arquivos que ainda não estão no aparelho. Para na primeira falha de rede. */
  async prefetchMissingBlobs(userId: string): Promise<number> {
    const cached = new Set(await listCachedReceiptIds());
    let downloaded = 0;
    for (const receipt of await listLocalReceipts(userId)) {
      if (cached.has(receipt.id)) continue;
      const result = await this.repository.downloadFile(receipt.storage_path);
      if (!result.ok) {
        if (result.kind === "retryable") break;
        continue;
      }
      await putReceiptBlob(receipt.id, new Blob([result.data], { type: receipt.mime_type }), receipt.mime_type);
      downloaded += 1;
    }
    return downloaded;
  }

  /** Valida, envia o arquivo, registra no banco e guarda metadado + arquivo no aparelho. */
  async createReceipt(
    userId: string,
    input: CreateReceiptInput,
    file: PreparedReceiptFile | null,
  ): Promise<ReceiptActionResult<LocalReceipt>> {
    const parsed = buildCreateReceiptSchema(this.today()).safeParse(input);
    const fieldErrors: Partial<Record<ReceiptFormField, string>> = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === "deliveredAt" || field === "appointmentId" || field === "notes") fieldErrors[field] ??= issue.message;
      }
    }
    if (!file) {
      fieldErrors.file = "Escolha a foto ou o PDF do comprovante.";
    } else {
      const check = validateReceiptFile({ mimeType: file.mimeType, sizeBytes: file.blob.size });
      if (!check.ok) {
        fieldErrors.file =
          check.reason === "unsupported_type"
            ? FILE_MESSAGES.unsupported
            : check.reason === "empty"
              ? FILE_MESSAGES.empty
              : FILE_MESSAGES.tooLarge;
      }
    }
    if (!parsed.success || !file || fieldErrors.file) return fail("Revise os campos destacados.", fieldErrors);

    const { deliveredAt, appointmentId, notes } = parsed.data;
    if (appointmentId) {
      const own = (await listLocalAppointments(userId)).some((appointment) => appointment.id === appointmentId);
      if (!own) return fail(RECEIPT_MESSAGES.appointmentNotFound, { appointmentId: RECEIPT_MESSAGES.appointmentNotFound });
    }

    const check = validateReceiptFile({ mimeType: file.mimeType, sizeBytes: file.blob.size });
    if (!check.ok) return fail(FILE_MESSAGES.unsupported, { file: FILE_MESSAGES.unsupported });

    const id = crypto.randomUUID();
    const storagePath = receiptStoragePath(userId, id, check.mimeType);

    const upload = await this.repository.uploadFile(storagePath, file.blob, check.mimeType);
    if (!upload.ok) {
      if (upload.kind === "retryable") return fail(RECEIPT_MESSAGES.offline);
      return fail(RECEIPT_MESSAGES.uploadRejected, { file: RECEIPT_MESSAGES.uploadRejected });
    }

    const insert = await this.repository.insertReceipt({
      id,
      user_id: userId,
      appointment_id: appointmentId ?? null,
      delivered_at: deliveredAt,
      storage_path: storagePath,
      mime_type: check.mimeType,
      file_size_bytes: file.blob.size,
      notes: notes ?? null,
    });
    if (!insert.ok) {
      // Sem registro no banco, o arquivo enviado ficaria órfão: remove (melhor esforço).
      await this.repository.removeFile(storagePath).catch(() => undefined);
      return fail(insert.kind === "retryable" ? RECEIPT_MESSAGES.offline : RECEIPT_MESSAGES.insertRejected);
    }

    await putLocalReceiptWithBlob(insert.data, file.blob);
    return { ok: true, data: insert.data };
  }

  /** Abre do aparelho; se não estiver salvo, baixa (com internet), salva e abre. */
  async openReceipt(id: string): Promise<ReceiptActionResult<OpenedReceipt>> {
    const cached = await getReceiptBlob(id);
    if (cached) return { ok: true, data: { blob: cached.blob, mimeType: cached.mimeType, fromDevice: true } };

    const receipt = await getLocalReceipt(id);
    if (!receipt) return fail(RECEIPT_MESSAGES.notFound);

    const download = await this.repository.downloadFile(receipt.storage_path);
    if (!download.ok) {
      return fail(download.kind === "retryable" ? RECEIPT_MESSAGES.offlineNotSaved : RECEIPT_MESSAGES.fileMissing);
    }
    const blob = new Blob([download.data], { type: receipt.mime_type });
    await putReceiptBlob(id, blob, receipt.mime_type);
    return { ok: true, data: { blob, mimeType: receipt.mime_type, fromDevice: false } };
  }

  /** "Salvar no aparelho": garante o arquivo em `receipt_blobs` para abrir em modo avião. */
  async saveToDevice(id: string): Promise<ReceiptActionResult<null>> {
    const result = await this.openReceipt(id);
    return result.ok ? { ok: true, data: null } : result;
  }

  /** Exclui no servidor (linha + arquivo) e no aparelho. Exige internet. */
  async deleteReceipt(id: string): Promise<ReceiptActionResult<null>> {
    const receipt = await getLocalReceipt(id);
    if (!receipt) return fail(RECEIPT_MESSAGES.notFound);

    const removed = await this.repository.deleteReceipt(id);
    if (!removed.ok) return fail(removed.kind === "retryable" ? RECEIPT_MESSAGES.offline : RECEIPT_MESSAGES.generic);

    // Linha apagada (ou já não existia): o arquivo sai em melhor esforço.
    await this.repository.removeFile(receipt.storage_path).catch(() => undefined);
    await deleteLocalReceipt(id);
    return { ok: true, data: null };
  }
}
