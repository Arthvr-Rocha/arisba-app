import { RECEIPT_MAX_BYTES, validateReceiptFile, type ReceiptMimeType } from "@/domain/receipts";

/**
 * Preparação de arquivos de comprovante no navegador, sem dependências:
 * PDF passa direto (só validação); imagens são reduzidas (maior lado até
 * 1600 px, sem ampliar) e recomprimidas em JPEG via <canvas>, com fundo branco
 * (PNG transparente não vira fundo preto). Reutilizável (ex.: foto da NF-e).
 */

export const MAX_IMAGE_SIDE = 1600;
/** Qualidade que preserva carimbos, assinaturas e números legíveis para a ADAB. */
export const JPEG_QUALITY = 0.82;

export const FILE_MESSAGES = {
  unsupported: "Formato não aceito. Envie uma foto (JPG, PNG ou WEBP) ou um PDF.",
  heic: "Fotos HEIC do iPhone não são aceitas. Em Ajustes → Câmera → Formatos, escolha “Mais compatível”, ou envie um print/PDF.",
  empty: "O arquivo está vazio. Escolha outro arquivo.",
  tooLarge: "Arquivo maior que 10 MB. Tire uma foto nova ou envie um PDF menor.",
  unreadable: "Não foi possível ler esta foto. Tire a foto de novo ou envie em JPG/PNG.",
} as const;

export interface PreparedReceiptFile {
  blob: Blob;
  mimeType: ReceiptMimeType;
  sizeBytes: number;
  /** `true` quando a imagem foi reduzida/recomprimida. */
  compressed: boolean;
}

export type PrepareResult = { ok: true; file: PreparedReceiptFile } | { ok: false; message: string };

/** Dimensões finais mantendo a proporção; nunca amplia. */
export function computeTargetDimensions(
  width: number,
  height: number,
  maxSide: number = MAX_IMAGE_SIDE,
): { width: number; height: number } {
  if (!(width > 0) || !(height > 0)) return { width: 0, height: 0 };
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * Escolhe o arquivo final: o original se já for válido e não maior que o
 * comprimido; senão o comprimido (se válido); senão nenhum.
 */
export function chooseOutput(
  original: { mimeType: string; sizeBytes: number },
  compressed: { sizeBytes: number } | null,
): "original" | "compressed" | "none" {
  const originalValid = validateReceiptFile(original).ok;
  const compressedValid = compressed !== null && compressed.sizeBytes > 0 && compressed.sizeBytes <= RECEIPT_MAX_BYTES;
  if (originalValid && (!compressedValid || original.sizeBytes <= (compressed?.sizeBytes ?? Infinity))) return "original";
  if (compressedValid) return "compressed";
  return "none";
}

export function looksLikeHeic(file: { type: string; name?: string }): boolean {
  return /hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name ?? "");
}

/** Mensagem para o resultado de `validateReceiptFile`. */
export function fileFailureMessage(file: { type: string; name?: string; size: number }): string | null {
  const check = validateReceiptFile({ mimeType: file.type, sizeBytes: file.size });
  if (check.ok) return null;
  if (check.reason === "unsupported_type") return looksLikeHeic(file) ? FILE_MESSAGES.heic : FILE_MESSAGES.unsupported;
  return check.reason === "empty" ? FILE_MESSAGES.empty : FILE_MESSAGES.tooLarge;
}

// ---------------------------------------------------------------------------
// Navegador
// ---------------------------------------------------------------------------

interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}

async function decodeImage(file: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.decoding = "async";
    image.src = url;
    await image.decode();
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, release: () => undefined };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

async function compressImage(file: Blob): Promise<Blob | null> {
  const image = await decodeImage(file);
  try {
    const { width, height } = computeTargetDimensions(image.width, image.height);
    if (width === 0 || height === 0) return null;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.imageSmoothingQuality = "high";
    context.drawImage(image.source, 0, 0, width, height);
    return await canvasToJpeg(canvas, JPEG_QUALITY);
  } finally {
    image.release();
  }
}

/** Valida e, se for imagem, reduz/comprime o arquivo escolhido pelo produtor. */
export async function prepareReceiptFile(file: File): Promise<PrepareResult> {
  const typeCheck = validateReceiptFile({ mimeType: file.type, sizeBytes: Math.max(file.size, 1) });
  if (!typeCheck.ok && typeCheck.reason === "unsupported_type") {
    return { ok: false, message: looksLikeHeic(file) ? FILE_MESSAGES.heic : FILE_MESSAGES.unsupported };
  }
  if (file.size <= 0) return { ok: false, message: FILE_MESSAGES.empty };

  if (file.type === "application/pdf") {
    const message = fileFailureMessage(file);
    if (message) return { ok: false, message };
    return { ok: true, file: { blob: file, mimeType: "application/pdf", sizeBytes: file.size, compressed: false } };
  }

  let compressed: Blob | null = null;
  try {
    compressed = await compressImage(file);
  } catch {
    compressed = null;
  }

  const choice = chooseOutput(
    { mimeType: file.type, sizeBytes: file.size },
    compressed ? { sizeBytes: compressed.size } : null,
  );
  if (choice === "compressed" && compressed) {
    return { ok: true, file: { blob: compressed, mimeType: "image/jpeg", sizeBytes: compressed.size, compressed: true } };
  }
  if (choice === "original" && typeCheck.ok) {
    return { ok: true, file: { blob: file, mimeType: typeCheck.mimeType, sizeBytes: file.size, compressed: false } };
  }
  return { ok: false, message: compressed === null ? FILE_MESSAGES.unreadable : FILE_MESSAGES.tooLarge };
}
