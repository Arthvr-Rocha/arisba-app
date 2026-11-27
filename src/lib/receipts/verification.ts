import { receivedLineSchema, type ReceivedLine } from "@/domain/receiving-groups";

/**
 * Verificação pública do Comprovante (`/verificar/<código>`, ticket 06).
 * Só lê o que a RPC `verify_return_receipt` pode devolver; qualquer outro
 * campo é ignorado (nunca chega à tela).
 */

export type VerificationResult =
  | { kind: "not_found" }
  | {
      kind: "found";
      status: "valid" | "cancelled";
      receiptNumber: string;
      issuedAt: string;
      locationName: string;
      locationMunicipality: string;
      items: ReceivedLine[];
      producerInitials: string;
      producerMunicipality: string;
      cancelledAt: string | null;
    };

const NOT_FOUND: VerificationResult = { kind: "not_found" };

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Resposta jsonb da RPC → resultado tipado. Formato inesperado = não encontrado. */
export function parseVerification(value: unknown): VerificationResult {
  if (typeof value !== "object" || value === null) return NOT_FOUND;
  const json = value as Record<string, unknown>;
  if (json.found !== true) return NOT_FOUND;
  if (json.status !== "valid" && json.status !== "cancelled") return NOT_FOUND;

  const items = Array.isArray(json.items)
    ? json.items.flatMap((item) => {
        const parsed = receivedLineSchema.safeParse(item);
        return parsed.success ? [parsed.data as ReceivedLine] : [];
      })
    : [];

  return {
    kind: "found",
    status: json.status,
    receiptNumber: text(json.receipt_number),
    issuedAt: text(json.issued_at),
    locationName: text(json.location_name),
    locationMunicipality: text(json.location_municipality),
    items,
    producerInitials: text(json.producer_initials),
    producerMunicipality: text(json.producer_municipality),
    cancelledAt: typeof json.cancelled_at === "string" ? json.cancelled_at : null,
  };
}

/** Código vindo da URL: só letras e números (o banco ignora traços), em maiúsculas, limitado. */
export function normalizeVerificationCode(raw: string): string {
  const upper = raw.toUpperCase();
  const groups = upper.split("-").map((part) => part.replace(/[^0-9A-Z]/g, ""));
  return groups.filter(Boolean).join("-").slice(0, 40);
}

/** Endereço que vai no QR: `<domínio do app>/verificar/<código>`. */
export function verificationUrl(origin: string, code: string): string {
  return `${origin.replace(/\/+$/, "")}/verificar/${code}`;
}
