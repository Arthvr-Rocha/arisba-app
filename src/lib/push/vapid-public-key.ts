/**
 * Chave pública VAPID do cliente.
 *
 * Só a chave PÚBLICA vem para o navegador (`NEXT_PUBLIC_VAPID_PUBLIC_KEY`,
 * referência literal para o Next embutir no bundle). A chave privada e a
 * service role ficam exclusivamente na Edge Function `send-deadline-alerts`.
 */

const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+={0,2}$/;

/** Converte base64url (ou base64) em bytes. Lança `TypeError` se a entrada for inválida. */
export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const trimmed = base64String.trim();
  if (!trimmed || !/^[A-Za-z0-9_+/-]+={0,2}$/.test(trimmed)) {
    throw new TypeError("Texto base64url inválido.");
  }
  const padding = "=".repeat((4 - (trimmed.replace(/=+$/, "").length % 4)) % 4);
  const base64 = (trimmed.replace(/=+$/, "") + padding).replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

/**
 * Valida a chave pública VAPID: base64url de um ponto P-256 não comprimido
 * (65 bytes começando com 0x04). Retorna a chave normalizada ou `null`.
 */
export function parseVapidPublicKey(raw: string | null | undefined): string | null {
  const value = raw?.trim();
  if (!value || !BASE64URL_PATTERN.test(value)) return null;
  try {
    const bytes = urlBase64ToUint8Array(value);
    return bytes.length === 65 && bytes[0] === 0x04 ? value.replace(/=+$/, "") : null;
  } catch {
    return null;
  }
}

/** Chave configurada no build, ou `null` (o build passa sem ela; o opt-in só fica indisponível). */
export function readVapidPublicKey(): string | null {
  return parseVapidPublicKey(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY);
}

/** `true` se a inscrição existente foi criada com a mesma chave pública VAPID. */
export function sameApplicationServerKey(current: ArrayBuffer | null | undefined, vapidPublicKey: string): boolean {
  if (!current) return true; // navegador não informa: assume a mesma
  const expected = urlBase64ToUint8Array(vapidPublicKey);
  const actual = new Uint8Array(current);
  return actual.length === expected.length && actual.every((byte, index) => byte === expected[index]);
}
