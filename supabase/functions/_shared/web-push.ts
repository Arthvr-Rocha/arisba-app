/**
 * Web Push sem dependências, só Web Crypto (`crypto.subtle`):
 * - VAPID (RFC 8292): JWT ES256 no cabeçalho `Authorization: vapid t=…, k=…`.
 * - Criptografia do payload (RFC 8291) com `Content-Encoding: aes128gcm` (RFC 8188).
 *
 * Roda no Deno (Edge Function) e no Node (Vitest) sem mudança.
 */
import { base64UrlDecode, base64UrlEncode, concatBytes, utf8, type Bytes } from "./base64url.ts";

/** Tamanho de registro anunciado no cabeçalho aes128gcm (um único registro). */
const RECORD_SIZE = 4096;
/** Cabeçalho: salt(16) + rs(4) + idlen(1) + chave pública do servidor(65). */
const HEADER_LENGTH = 16 + 4 + 1 + 65;
/** Limite prático dos serviços de push para o corpo cifrado. */
export const MAX_ENCRYPTED_BODY = 4096;
/** Maior payload em texto que cabe em um registro (corpo − cabeçalho − tag(16) − delimitador(1)). */
export const MAX_PAYLOAD_BYTES = MAX_ENCRYPTED_BODY - HEADER_LENGTH - 16 - 1;

const P256 = { name: "ECDH", namedCurve: "P-256" } as const;

export interface PushSubscriptionTarget {
  endpoint: string;
  /** Chave pública do navegador (base64url, 65 bytes). */
  p256dh: string;
  /** Segredo de autenticação do navegador (base64url, 16 bytes). */
  auth: string;
}

export interface VapidKeys {
  /** Ponto P-256 não comprimido em base64url (65 bytes, começa com 0x04). */
  publicKey: string;
  /** Escalar `d` da chave privada em base64url (32 bytes). */
  privateKey: string;
  /** `mailto:` ou `https:` de contato exigido pelos serviços de push. */
  subject: string;
}

export interface PreparedVapid {
  publicKey: string;
  subject: string;
  signingKey: CryptoKey;
}

export class VapidConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VapidConfigError";
  }
}

function decodePublicPoint(value: string, label: string): Bytes {
  let bytes: Bytes;
  try {
    bytes = base64UrlDecode(value);
  } catch {
    throw new VapidConfigError(`${label}: base64url inválido.`);
  }
  if (bytes.length !== 65 || bytes[0] !== 0x04) {
    throw new VapidConfigError(`${label}: esperado ponto P-256 não comprimido (65 bytes).`);
  }
  return bytes;
}

function privateJwk(publicPoint: Bytes, privateKey: string): JsonWebKey {
  return {
    kty: "EC",
    crv: "P-256",
    x: base64UrlEncode(publicPoint.subarray(1, 33)),
    y: base64UrlEncode(publicPoint.subarray(33, 65)),
    d: privateKey.trim().replace(/=+$/, ""),
    ext: false,
  };
}

/** Valida as chaves e importa a privada para assinar o JWT (ES256). */
export async function prepareVapid(keys: VapidKeys): Promise<PreparedVapid> {
  const publicKey = keys.publicKey.trim().replace(/=+$/, "");
  const subject = keys.subject.trim();
  const publicPoint = decodePublicPoint(publicKey, "VAPID_PUBLIC_KEY");

  let privateBytes: Bytes;
  try {
    privateBytes = base64UrlDecode(keys.privateKey);
  } catch {
    throw new VapidConfigError("VAPID_PRIVATE_KEY: base64url inválido.");
  }
  if (privateBytes.length !== 32) throw new VapidConfigError("VAPID_PRIVATE_KEY: esperado 32 bytes.");
  if (!/^(mailto:[^\s@]+@[^\s@]+|https:\/\/\S+)$/.test(subject)) {
    throw new VapidConfigError("VAPID_SUBJECT: use mailto:email@dominio ou https://site.");
  }

  let signingKey: CryptoKey;
  try {
    signingKey = await crypto.subtle.importKey(
      "jwk",
      privateJwk(publicPoint, keys.privateKey),
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign"],
    );
  } catch {
    throw new VapidConfigError("VAPID_PRIVATE_KEY não corresponde a VAPID_PUBLIC_KEY.");
  }

  // Nem todo runtime confere se `d` pertence a (x, y): assina e verifica com a pública.
  const probe = utf8("arisba-vapid-check");
  const verifyKey = await crypto.subtle.importKey("raw", publicPoint, { name: "ECDSA", namedCurve: "P-256" }, false, [
    "verify",
  ]);
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, signingKey, probe);
  if (!(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, verifyKey, signature, probe))) {
    throw new VapidConfigError("VAPID_PRIVATE_KEY não corresponde a VAPID_PUBLIC_KEY.");
  }
  return { publicKey, subject, signingKey };
}

/** Validade do JWT VAPID (máximo permitido: 24 h). */
export const VAPID_JWT_TTL_SECONDS = 12 * 60 * 60;

/** JWT ES256 (assinatura JOSE r||s de 64 bytes, formato nativo do Web Crypto). */
export async function createVapidJwt(
  vapid: PreparedVapid,
  audience: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): Promise<string> {
  const header = base64UrlEncode(utf8(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = base64UrlEncode(
    utf8(JSON.stringify({ aud: audience, exp: nowSeconds + VAPID_JWT_TTL_SECONDS, sub: vapid.subject })),
  );
  const unsigned = `${header}.${claims}`;
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, vapid.signingKey, utf8(unsigned));
  return `${unsigned}.${base64UrlEncode(signature)}`;
}

/** `Authorization` do RFC 8292 para o endpoint informado (aud = origem do serviço de push). */
export async function vapidAuthorization(vapid: PreparedVapid, endpoint: string, nowSeconds?: number): Promise<string> {
  const jwt = await createVapidJwt(vapid, new URL(endpoint).origin, nowSeconds);
  return `vapid t=${jwt}, k=${vapid.publicKey}`;
}

async function hkdf(salt: Bytes, ikm: Bytes, info: Bytes, lengthBytes: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, lengthBytes * 8);
  return new Uint8Array(bits);
}

/** Par de chaves efêmero do servidor (injetável nos testes com o vetor do RFC 8291). */
export interface LocalKeyPair {
  privateKey: CryptoKey;
  publicKeyRaw: Bytes;
}

export async function generateLocalKeyPair(): Promise<LocalKeyPair> {
  const pair = (await crypto.subtle.generateKey(P256, true, ["deriveBits"])) as CryptoKeyPair;
  return { privateKey: pair.privateKey, publicKeyRaw: new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)) };
}

export interface EncryptOptions {
  salt?: Bytes;
  localKeyPair?: LocalKeyPair;
}

/**
 * Cifra o payload para a inscrição (RFC 8291 §3.4, um único registro aes128gcm):
 * ecdh → IKM (info "WebPush: info") → CEK/NONCE (RFC 8188) → AES-128-GCM.
 */
export async function encryptPushPayload(
  plaintext: Uint8Array,
  target: Pick<PushSubscriptionTarget, "p256dh" | "auth">,
  options: EncryptOptions = {},
): Promise<Bytes> {
  if (plaintext.length > MAX_PAYLOAD_BYTES) {
    throw new RangeError(`Payload de push grande demais (${plaintext.length} > ${MAX_PAYLOAD_BYTES} bytes).`);
  }
  const uaPublic = decodePublicPoint(target.p256dh, "p256dh");
  const authSecret = base64UrlDecode(target.auth);
  if (authSecret.length !== 16) throw new RangeError("auth: esperado 16 bytes.");

  const local = options.localKeyPair ?? (await generateLocalKeyPair());
  const salt = options.salt ?? crypto.getRandomValues(new Uint8Array(16));
  if (salt.length !== 16) throw new RangeError("salt: esperado 16 bytes.");

  const uaKey = await crypto.subtle.importKey("raw", uaPublic, P256, false, []);
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, local.privateKey, 256),
  );

  const keyInfo = concatBytes(utf8("WebPush: info\0"), uaPublic, local.publicKeyRaw);
  const ikm = await hkdf(authSecret, ecdhSecret, keyInfo, 32);
  const cek = await hkdf(salt, ikm, utf8("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, utf8("Content-Encoding: nonce\0"), 12);

  const aesKey = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  // Delimitador 0x02 = último (e único) registro, sem padding extra.
  const padded = concatBytes(plaintext, new Uint8Array([0x02]));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce, tagLength: 128 }, aesKey, padded),
  );

  const header = new Uint8Array(HEADER_LENGTH);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, RECORD_SIZE, false);
  header[20] = local.publicKeyRaw.length;
  header.set(local.publicKeyRaw, 21);
  return concatBytes(header, ciphertext);
}

/**
 * Serviços de push aceitos (Chrome/Android, Firefox, Safari/iOS, Edge).
 * Evita que um endpoint arbitrário gravado no banco faça a Edge Function
 * chamar endereços internos ou de terceiros.
 */
export function isAllowedPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
  const host = url.hostname.toLowerCase();
  return (
    host === "fcm.googleapis.com" ||
    host === "updates.push.services.mozilla.com" ||
    host === "web.push.apple.com" ||
    host.endsWith(".push.apple.com") ||
    host.endsWith(".notify.windows.com")
  );
}

export interface SendWebPushOptions {
  subscription: PushSubscriptionTarget;
  payload: string;
  vapid: PreparedVapid;
  /** Segundos que o serviço de push guarda a mensagem se o celular estiver desligado. */
  ttlSeconds?: number;
  urgency?: "very-low" | "low" | "normal" | "high";
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  nowSeconds?: number;
  encryptOptions?: EncryptOptions;
}

/** Envia um push. Retorna o status HTTP do serviço de push; erros de rede propagam. */
export async function sendWebPush(options: SendWebPushOptions): Promise<{ status: number }> {
  const { subscription, vapid } = options;
  if (!isAllowedPushEndpoint(subscription.endpoint)) {
    throw new Error("Endpoint de push não permitido.");
  }
  const body = await encryptPushPayload(utf8(options.payload), subscription, options.encryptOptions);
  const fetchImpl = options.fetchImpl ?? fetch;
  const response = await fetchImpl(subscription.endpoint, {
    method: "POST",
    headers: {
      Authorization: await vapidAuthorization(vapid, subscription.endpoint, options.nowSeconds),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: String(options.ttlSeconds ?? 24 * 60 * 60),
      Urgency: options.urgency ?? "high",
    },
    body,
    signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
  });
  // Libera a conexão (o corpo da resposta não interessa).
  await response.body?.cancel().catch(() => undefined);
  return { status: response.status };
}
