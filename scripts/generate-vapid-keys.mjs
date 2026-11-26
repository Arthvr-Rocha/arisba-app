// Gera um par de chaves VAPID (P-256) para o Web Push, só com Web Crypto do Node.
// Uso: node scripts/generate-vapid-keys.mjs
// A PÚBLICA vai em NEXT_PUBLIC_VAPID_PUBLIC_KEY (.env.local/Vercel) e em VAPID_PUBLIC_KEY (Edge Function).
// A PRIVADA vai SOMENTE em VAPID_PRIVATE_KEY da Edge Function (supabase secrets set). Nunca commite.

const toBase64Url = (bytes) => Buffer.from(bytes).toString("base64url");

const { publicKey, privateKey } = await globalThis.crypto.subtle.generateKey(
  { name: "ECDSA", namedCurve: "P-256" },
  true,
  ["sign", "verify"],
);
const publicRaw = new Uint8Array(await globalThis.crypto.subtle.exportKey("raw", publicKey));
const privateJwk = await globalThis.crypto.subtle.exportKey("jwk", privateKey);
const cronSecret = toBase64Url(globalThis.crypto.getRandomValues(new Uint8Array(32)));

process.stdout.write(
  [
    `NEXT_PUBLIC_VAPID_PUBLIC_KEY=${toBase64Url(publicRaw)}`,
    `VAPID_PUBLIC_KEY=${toBase64Url(publicRaw)}`,
    `VAPID_PRIVATE_KEY=${privateJwk.d}`,
    `CRON_SECRET=${cronSecret}`,
    "",
  ].join("\n"),
);
