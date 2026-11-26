import { createDecipheriv, createECDH, hkdfSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { base64UrlDecode, base64UrlEncode, concatBytes, utf8 } from "./base64url.ts";
import {
  MAX_PAYLOAD_BYTES,
  VAPID_JWT_TTL_SECONDS,
  VapidConfigError,
  createVapidJwt,
  encryptPushPayload,
  generateLocalKeyPair,
  isAllowedPushEndpoint,
  prepareVapid,
  sendWebPush,
  vapidAuthorization,
  type LocalKeyPair,
} from "./web-push.ts";

/** Vetor de teste oficial do RFC 8291, seção 5. */
const RFC8291 = {
  plaintext: "When I grow up, I want to be a watermelon",
  asPrivate: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  asPublic: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  uaPrivate: "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94",
  uaPublic: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  salt: "DGv6ra1nlYgDCS1FRnbzlw",
  authSecret: "BTBZMqHH6r4Tts7J_aSIgg",
  body:
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
};

async function importRfcServerKeys(): Promise<LocalKeyPair> {
  const publicKeyRaw = base64UrlDecode(RFC8291.asPublic);
  const privateKey = await crypto.subtle.importKey(
    "jwk",
    {
      kty: "EC",
      crv: "P-256",
      x: base64UrlEncode(publicKeyRaw.subarray(1, 33)),
      y: base64UrlEncode(publicKeyRaw.subarray(33, 65)),
      d: RFC8291.asPrivate,
    },
    { name: "ECDH", namedCurve: "P-256" },
    false,
    ["deriveBits"],
  );
  return { privateKey, publicKeyRaw };
}

/**
 * Decifra como o navegador faria — implementação independente com node:crypto
 * (OpenSSL), sem reaproveitar nada de web-push.ts.
 */
function decryptAsUserAgent(body: Uint8Array, uaPrivate: string, uaPublic: string, authSecret: string): string {
  const buffer = Buffer.from(body);
  const salt = buffer.subarray(0, 16);
  const recordSize = buffer.readUInt32BE(16);
  const idLength = buffer[20] ?? 0;
  const serverPublic = buffer.subarray(21, 21 + idLength);
  const ciphertext = buffer.subarray(21 + idLength);
  expect(recordSize).toBe(4096);
  expect(ciphertext.length).toBeLessThanOrEqual(recordSize);

  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(Buffer.from(base64UrlDecode(uaPrivate)));
  const shared = ecdh.computeSecret(serverPublic);
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0"), Buffer.from(base64UrlDecode(uaPublic)), serverPublic]);
  const ikm = Buffer.from(hkdfSync("sha256", shared, Buffer.from(base64UrlDecode(authSecret)), keyInfo, 32));
  const cek = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));

  const decipher = createDecipheriv("aes-128-gcm", cek, nonce);
  decipher.setAuthTag(ciphertext.subarray(ciphertext.length - 16));
  const padded = Buffer.concat([decipher.update(ciphertext.subarray(0, ciphertext.length - 16)), decipher.final()]);
  const delimiter = padded.lastIndexOf(0x02);
  expect(delimiter).toBeGreaterThanOrEqual(0);
  expect(padded.subarray(delimiter + 1).every((byte) => byte === 0)).toBe(true);
  return padded.subarray(0, delimiter).toString("utf8");
}

/** Cria uma inscrição "de navegador" de verdade (par ECDH + auth aleatório). */
function fakeBrowserSubscription() {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return {
    uaPrivate: base64UrlEncode(ecdh.getPrivateKey()),
    p256dh: base64UrlEncode(ecdh.getPublicKey()),
    auth: base64UrlEncode(crypto.getRandomValues(new Uint8Array(16))),
  };
}

async function generateVapidKeys() {
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const publicKey = base64UrlEncode(await crypto.subtle.exportKey("raw", pair.publicKey));
  return { publicKey, privateKey: jwk.d ?? "", subject: "mailto:ilheus@example.org", verifyKey: pair.publicKey };
}

describe("encryptPushPayload (RFC 8291 aes128gcm)", () => {
  it("reproduz exatamente o vetor de teste do RFC 8291 §5", async () => {
    const body = await encryptPushPayload(
      utf8(RFC8291.plaintext),
      { p256dh: RFC8291.uaPublic, auth: RFC8291.authSecret },
      { salt: base64UrlDecode(RFC8291.salt), localKeyPair: await importRfcServerKeys() },
    );
    expect(base64UrlEncode(body)).toBe(RFC8291.body);
  });

  it("o corpo do RFC decifra com a implementação independente (node:crypto)", () => {
    expect(
      decryptAsUserAgent(base64UrlDecode(RFC8291.body), RFC8291.uaPrivate, RFC8291.uaPublic, RFC8291.authSecret),
    ).toBe(RFC8291.plaintext);
  });

  it("ida e volta com chaves efêmeras e salt aleatório (acentos em UTF-8)", async () => {
    const browser = fakeBrowserSubscription();
    const payload = JSON.stringify({ title: "Prazo de devolução — ARISBA", body: "Faltam 7 dias", url: "/prazos" });
    const first = await encryptPushPayload(utf8(payload), browser);
    const second = await encryptPushPayload(utf8(payload), browser);
    expect(base64UrlEncode(first)).not.toBe(base64UrlEncode(second)); // salt/chave novos a cada envio
    expect(decryptAsUserAgent(first, browser.uaPrivate, browser.p256dh, browser.auth)).toBe(payload);
    expect(decryptAsUserAgent(second, browser.uaPrivate, browser.p256dh, browser.auth)).toBe(payload);
  });

  it("cabeçalho: salt(16) + rs=4096 + idlen=65 + chave pública efêmera", async () => {
    const local = await generateLocalKeyPair();
    const body = await encryptPushPayload(utf8("oi"), fakeBrowserSubscription(), { localKeyPair: local });
    expect(new DataView(body.buffer).getUint32(16)).toBe(4096);
    expect(body[20]).toBe(65);
    expect([...body.subarray(21, 86)]).toEqual([...local.publicKeyRaw]);
    expect(body.length).toBe(86 + 2 + 1 + 16);
  });

  it("recusa payload maior que um registro e chaves malformadas", async () => {
    const browser = fakeBrowserSubscription();
    await expect(encryptPushPayload(new Uint8Array(MAX_PAYLOAD_BYTES + 1), browser)).rejects.toThrow(RangeError);
    await expect(encryptPushPayload(utf8("x"), { ...browser, auth: "AAAA" })).rejects.toThrow(RangeError);
    await expect(encryptPushPayload(utf8("x"), { ...browser, p256dh: "AAAA" })).rejects.toThrow();
  });

  it("payload no limite exato ainda cabe em 4096 bytes", async () => {
    const body = await encryptPushPayload(new Uint8Array(MAX_PAYLOAD_BYTES), fakeBrowserSubscription());
    expect(body.length).toBe(4096);
  });
});

describe("VAPID (RFC 8292)", () => {
  it("prepareVapid valida tamanho, par de chaves e subject", async () => {
    const keys = await generateVapidKeys();
    await expect(prepareVapid(keys)).resolves.toMatchObject({ publicKey: keys.publicKey, subject: keys.subject });

    const other = await generateVapidKeys();
    await expect(prepareVapid({ ...keys, privateKey: other.privateKey })).rejects.toThrow(VapidConfigError);
    await expect(prepareVapid({ ...keys, publicKey: "AAAA" })).rejects.toThrow(VapidConfigError);
    await expect(prepareVapid({ ...keys, privateKey: "AAAA" })).rejects.toThrow(VapidConfigError);
    await expect(prepareVapid({ ...keys, subject: "contato@example.org" })).rejects.toThrow(VapidConfigError);
    await expect(prepareVapid({ ...keys, subject: "https://arisba.example" })).resolves.toBeTruthy();
  });

  it("JWT ES256: cabeçalho, claims (aud = origem, exp ≤ 24 h, sub) e assinatura verificável", async () => {
    const keys = await generateVapidKeys();
    const vapid = await prepareVapid(keys);
    const now = 1_790_000_000;
    const jwt = await createVapidJwt(vapid, "https://fcm.googleapis.com", now);
    const [header = "", claims = "", signature = ""] = jwt.split(".");

    expect(JSON.parse(new TextDecoder().decode(base64UrlDecode(header)))).toEqual({ typ: "JWT", alg: "ES256" });
    expect(JSON.parse(new TextDecoder().decode(base64UrlDecode(claims)))).toEqual({
      aud: "https://fcm.googleapis.com",
      exp: now + VAPID_JWT_TTL_SECONDS,
      sub: "mailto:ilheus@example.org",
    });
    expect(VAPID_JWT_TTL_SECONDS).toBeLessThanOrEqual(24 * 60 * 60);
    expect(base64UrlDecode(signature).length).toBe(64);
    const valid = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      keys.verifyKey,
      base64UrlDecode(signature),
      utf8(`${header}.${claims}`),
    );
    expect(valid).toBe(true);
  });

  it("Authorization usa a origem do endpoint como aud e anexa k=<chave pública>", async () => {
    const keys = await generateVapidKeys();
    const vapid = await prepareVapid(keys);
    const value = await vapidAuthorization(vapid, "https://web.push.apple.com/QGuQy-abc?x=1", 1_790_000_000);
    expect(value).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=/);
    expect(value.endsWith(`, k=${keys.publicKey}`)).toBe(true);
    const claims = value.slice("vapid t=".length).split(".")[1] ?? "";
    expect(JSON.parse(new TextDecoder().decode(base64UrlDecode(claims))).aud).toBe("https://web.push.apple.com");
  });
});

describe("isAllowedPushEndpoint", () => {
  it.each([
    "https://fcm.googleapis.com/fcm/send/abc",
    "https://updates.push.services.mozilla.com/wpush/v2/abc",
    "https://web.push.apple.com/QGuQy",
    "https://api.push.apple.com/3/device/abc",
    "https://wns2-par02p.notify.windows.com/w/?token=abc",
  ])("aceita %s", (endpoint) => {
    expect(isAllowedPushEndpoint(endpoint)).toBe(true);
  });

  it.each([
    "http://fcm.googleapis.com/fcm/send/abc",
    "https://fcm.googleapis.com:8443/fcm/send/abc",
    "https://user:pass@fcm.googleapis.com/x",
    "https://evil.example/fcm.googleapis.com",
    "https://fcm.googleapis.com.evil.example/x",
    "https://localhost/push",
    "https://169.254.169.254/latest",
    "não é url",
  ])("recusa %s", (endpoint) => {
    expect(isAllowedPushEndpoint(endpoint)).toBe(false);
  });
});

describe("sendWebPush", () => {
  it("POST cifrado com cabeçalhos do RFC 8030/8291/8292 e corpo decifrável", async () => {
    const keys = await generateVapidKeys();
    const vapid = await prepareVapid(keys);
    const browser = fakeBrowserSubscription();
    const requests: { url: string; init: RequestInit }[] = [];
    const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
      requests.push({ url: String(url), init: init ?? {} });
      return new Response(null, { status: 201 });
    }) as typeof fetch;

    const result = await sendWebPush({
      subscription: { endpoint: "https://fcm.googleapis.com/fcm/send/abc", p256dh: browser.p256dh, auth: browser.auth },
      payload: '{"title":"Prazo"}',
      vapid,
      ttlSeconds: 3600,
      fetchImpl,
    });

    expect(result).toEqual({ status: 201 });
    const request = requests[0];
    expect(request?.url).toBe("https://fcm.googleapis.com/fcm/send/abc");
    expect(request?.init.method).toBe("POST");
    const headers = new Headers(request?.init.headers);
    expect(headers.get("content-encoding")).toBe("aes128gcm");
    expect(headers.get("content-type")).toBe("application/octet-stream");
    expect(headers.get("ttl")).toBe("3600");
    expect(headers.get("urgency")).toBe("high");
    expect(headers.get("authorization")).toMatch(/^vapid t=.+, k=/);
    const body = request?.init.body as Uint8Array;
    expect(decryptAsUserAgent(body, browser.uaPrivate, browser.p256dh, browser.auth)).toBe('{"title":"Prazo"}');
  });

  it("devolve o status do serviço (404/410 = inscrição expirada)", async () => {
    const vapid = await prepareVapid(await generateVapidKeys());
    const browser = fakeBrowserSubscription();
    const fetchImpl = (async () => new Response("gone", { status: 410 })) as typeof fetch;
    await expect(
      sendWebPush({
        subscription: { endpoint: "https://web.push.apple.com/x", p256dh: browser.p256dh, auth: browser.auth },
        payload: "{}",
        vapid,
        fetchImpl,
      }),
    ).resolves.toEqual({ status: 410 });
  });

  it("endpoint fora da lista nunca é chamado", async () => {
    const vapid = await prepareVapid(await generateVapidKeys());
    const browser = fakeBrowserSubscription();
    let called = false;
    const fetchImpl = (async () => {
      called = true;
      return new Response(null, { status: 201 });
    }) as typeof fetch;
    await expect(
      sendWebPush({
        subscription: { endpoint: "https://intranet.example/push", p256dh: browser.p256dh, auth: browser.auth },
        payload: "{}",
        vapid,
        fetchImpl,
      }),
    ).rejects.toThrow("não permitido");
    expect(called).toBe(false);
  });
});

describe("base64url", () => {
  it("ida e volta e concatenação", () => {
    const bytes = concatBytes(new Uint8Array([0, 255]), utf8("ç"));
    expect([...base64UrlDecode(base64UrlEncode(bytes))]).toEqual([0, 255, 0xc3, 0xa7]);
    expect(base64UrlEncode(new Uint8Array([251, 255]))).toBe("-_8");
    expect(() => base64UrlDecode("a")).toThrow(TypeError);
    expect(() => base64UrlDecode("a+b/")).toThrow(TypeError);
  });
});
