import { afterEach, describe, expect, it, vi } from "vitest";
import {
  parseVapidPublicKey,
  readVapidPublicKey,
  sameApplicationServerKey,
  urlBase64ToUint8Array,
} from "./vapid-public-key";

/** Chave pública de teste (RFC 8291, seção 5). */
const PUBLIC_KEY =
  "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("urlBase64ToUint8Array", () => {
  it("decodifica base64url sem padding", () => {
    expect([...urlBase64ToUint8Array("AQID_-8")]).toEqual([1, 2, 3, 255, 239]);
  });

  it("aceita base64 padrão com padding", () => {
    expect([...urlBase64ToUint8Array("AQID/+8=")]).toEqual([1, 2, 3, 255, 239]);
  });

  it("decodifica a chave pública VAPID em 65 bytes (0x04 + X + Y)", () => {
    const bytes = urlBase64ToUint8Array(PUBLIC_KEY);
    expect(bytes.length).toBe(65);
    expect(bytes[0]).toBe(0x04);
  });

  it.each(["", "   ", "não é base64!", "abc$"])("rejeita %j", (value) => {
    expect(() => urlBase64ToUint8Array(value)).toThrow(TypeError);
  });
});

describe("parseVapidPublicKey", () => {
  it("aceita a chave válida (e remove espaços)", () => {
    expect(parseVapidPublicKey(`  ${PUBLIC_KEY}\n`)).toBe(PUBLIC_KEY);
  });

  it.each([undefined, null, "", "   ", "AQID", PUBLIC_KEY.slice(0, 40), `A${PUBLIC_KEY.slice(1)}`, "chave+com/base64=="])(
    "retorna null para %j",
    (value) => {
      expect(parseVapidPublicKey(value)).toBeNull();
    },
  );

  it("readVapidPublicKey: null sem a variável (build sem .env.local)", () => {
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "");
    expect(readVapidPublicKey()).toBeNull();
  });

  it("readVapidPublicKey: lê NEXT_PUBLIC_VAPID_PUBLIC_KEY", () => {
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", PUBLIC_KEY);
    expect(readVapidPublicKey()).toBe(PUBLIC_KEY);
  });
});

describe("sameApplicationServerKey", () => {
  it("compara bytes da inscrição com a chave configurada", () => {
    const bytes = urlBase64ToUint8Array(PUBLIC_KEY);
    expect(sameApplicationServerKey(bytes.buffer, PUBLIC_KEY)).toBe(true);
    const other = bytes.slice();
    other[10] = (other[10] ?? 0) ^ 0xff;
    expect(sameApplicationServerKey(other.buffer, PUBLIC_KEY)).toBe(false);
  });

  it("sem informação do navegador → assume a mesma chave", () => {
    expect(sameApplicationServerKey(null, PUBLIC_KEY)).toBe(true);
    expect(sameApplicationServerKey(undefined, PUBLIC_KEY)).toBe(true);
  });
});
