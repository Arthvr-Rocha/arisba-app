import { addDays, calculateDaysRemaining } from "./deadlines";
import type { IsoDateString } from "./types";

/**
 * Regras puras da carteira de comprovantes de devolução.
 * Guarda mínima: 1 ano (365 dias corridos) após a entrega, para fiscalização da ADAB.
 * Arquivos: alinhados ao bucket `receipts` e à constraint de `public.receipts`.
 */

export const RECEIPT_RETENTION_DAYS = 365;

export const RECEIPT_MIME_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;
export type ReceiptMimeType = (typeof RECEIPT_MIME_TYPES)[number];

/** Limite do bucket `receipts` (10 MB). */
export const RECEIPT_MAX_BYTES = 10_485_760;

export function isReceiptMimeType(value: string): value is ReceiptMimeType {
  return (RECEIPT_MIME_TYPES as readonly string[]).includes(value);
}

/** Data até a qual o comprovante precisa ser guardado (entrega + 365 dias corridos). */
export function receiptRetentionUntil(deliveredAt: IsoDateString): IsoDateString {
  return addDays(deliveredAt, RECEIPT_RETENTION_DAYS);
}

export interface ReceiptRetention {
  keepUntil: IsoDateString;
  /** Dias até o fim da guarda mínima (negativo = já passou). */
  daysRemaining: number;
  /** Ainda dentro do período mínimo obrigatório de guarda (hoje <= keepUntil). */
  withinMandatoryPeriod: boolean;
}

export function describeReceiptRetention(deliveredAt: IsoDateString, today: IsoDateString): ReceiptRetention {
  const keepUntil = receiptRetentionUntil(deliveredAt);
  const daysRemaining = calculateDaysRemaining(keepUntil, today);
  return { keepUntil, daysRemaining, withinMandatoryPeriod: daysRemaining >= 0 };
}

export type ReceiptFileFailure = "unsupported_type" | "empty" | "too_large";
export type ReceiptFileCheck = { ok: true; mimeType: ReceiptMimeType } | { ok: false; reason: ReceiptFileFailure };

export function validateReceiptFile(file: { mimeType: string; sizeBytes: number }): ReceiptFileCheck {
  if (!isReceiptMimeType(file.mimeType)) return { ok: false, reason: "unsupported_type" };
  if (!(file.sizeBytes > 0)) return { ok: false, reason: "empty" };
  if (file.sizeBytes > RECEIPT_MAX_BYTES) return { ok: false, reason: "too_large" };
  return { ok: true, mimeType: file.mimeType };
}

const EXTENSIONS: Record<ReceiptMimeType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

export function receiptFileExtension(mimeType: ReceiptMimeType): string {
  return EXTENSIONS[mimeType];
}

/** Caminho no bucket `receipts`: `<userId>/<receiptId>.<ext>` (exigido pelo RLS; sem prefixo "receipts/"). */
export function receiptStoragePath(userId: string, receiptId: string, mimeType: ReceiptMimeType): string {
  return `${userId}/${receiptId}.${receiptFileExtension(mimeType)}`;
}
