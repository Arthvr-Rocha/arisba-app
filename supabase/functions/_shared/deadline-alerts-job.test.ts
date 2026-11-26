import { createECDH } from "node:crypto";
import { describe, expect, it } from "vitest";
import { base64UrlEncode } from "./base64url.ts";
import {
  JobConfigError,
  createDeadlineAlertsHandler,
  createJobFromEnv,
  isAuthorizedCronRequest,
} from "./deadline-alerts-job.ts";
import type { DispatchSummary } from "./milestone-dispatch.ts";

const SECRET = "segredo-do-cron-com-32-caracteres!!";
const EMPTY: DispatchSummary = { evaluated: 0, sent: 0, logged: 0, expiredRemoved: 0, failed: 0 };

function post(authorization?: string, method = "POST") {
  return new Request("https://abc.supabase.co/functions/v1/send-deadline-alerts", {
    method,
    headers: authorization ? { Authorization: authorization } : {},
  });
}

describe("isAuthorizedCronRequest", () => {
  it("aceita só Bearer <CRON_SECRET> exato", async () => {
    expect(await isAuthorizedCronRequest(`Bearer ${SECRET}`, SECRET)).toBe(true);
    expect(await isAuthorizedCronRequest(`Bearer ${SECRET}x`, SECRET)).toBe(false);
    expect(await isAuthorizedCronRequest(`Bearer ${SECRET.slice(0, -1)}`, SECRET)).toBe(false);
    expect(await isAuthorizedCronRequest(SECRET, SECRET)).toBe(false);
    expect(await isAuthorizedCronRequest(`Basic ${SECRET}`, SECRET)).toBe(false);
    expect(await isAuthorizedCronRequest(null, SECRET)).toBe(false);
    expect(await isAuthorizedCronRequest("Bearer ", SECRET)).toBe(false);
  });

  it("sem CRON_SECRET (ou curto demais) recusa tudo — nunca fica aberto", async () => {
    expect(await isAuthorizedCronRequest("Bearer ", undefined)).toBe(false);
    expect(await isAuthorizedCronRequest("Bearer undefined", undefined)).toBe(false);
    expect(await isAuthorizedCronRequest("Bearer ", "")).toBe(false);
    expect(await isAuthorizedCronRequest("Bearer curto", "curto")).toBe(false);
  });
});

describe("createDeadlineAlertsHandler", () => {
  it("401 sem Authorization e não executa o job", async () => {
    let ran = false;
    const handler = createDeadlineAlertsHandler({
      cronSecret: SECRET,
      run: async () => {
        ran = true;
        return EMPTY;
      },
    });
    for (const request of [post(), post("Bearer errado"), post(`Bearer ${SECRET}`.toLowerCase())]) {
      const response = await handler(request);
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: "unauthorized" });
    }
    expect(ran).toBe(false);
  });

  it("401 quando CRON_SECRET não está configurado (e avisa no log)", async () => {
    const logs: string[] = [];
    const handler = createDeadlineAlertsHandler({ cronSecret: undefined, run: async () => EMPTY, logError: (m) => logs.push(m) });
    expect((await handler(post("Bearer undefined"))).status).toBe(401);
    expect(logs[0]).toContain("CRON_SECRET");
  });

  it("405 para GET autenticado", async () => {
    const handler = createDeadlineAlertsHandler({ cronSecret: SECRET, run: async () => EMPTY });
    const response = await handler(post(`Bearer ${SECRET}`, "GET"));
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST");
  });

  it("200 com o resumo JSON", async () => {
    const summary = { evaluated: 3, sent: 2, logged: 2, expiredRemoved: 1, failed: 0 };
    const handler = createDeadlineAlertsHandler({ cronSecret: SECRET, run: async () => summary });
    const response = await handler(post(`Bearer ${SECRET}`));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual(summary);
  });

  it("500 sem vazar detalhes internos", async () => {
    const logs: unknown[] = [];
    const handler = createDeadlineAlertsHandler({
      cronSecret: SECRET,
      run: async () => {
        throw new Error("senha do banco: xyz");
      },
      logError: (_m, e) => logs.push(e),
    });
    const response = await handler(post(`Bearer ${SECRET}`));
    expect(response.status).toBe(500);
    const text = await response.text();
    expect(text).toBe('{"error":"internal_error"}');
    expect(logs).toHaveLength(1);

    const misconfigured = createDeadlineAlertsHandler({
      cronSecret: SECRET,
      run: async () => {
        throw new JobConfigError("VAPID_PRIVATE_KEY ausente");
      },
      logError: () => {},
    });
    expect(await (await misconfigured(post(`Bearer ${SECRET}`))).json()).toEqual({ error: "misconfigured" });
  });
});

describe("createJobFromEnv (ponta a ponta com REST e push falsos)", () => {
  async function vapidEnv() {
    const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
      "sign",
      "verify",
    ])) as CryptoKeyPair;
    return {
      VAPID_PUBLIC_KEY: base64UrlEncode(await crypto.subtle.exportKey("raw", pair.publicKey)),
      VAPID_PRIVATE_KEY: (await crypto.subtle.exportKey("jwk", pair.privateKey)).d ?? "",
      VAPID_SUBJECT: "mailto:ilheus@example.org",
      SUPABASE_URL: "https://abc.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "sb_secret_teste",
    };
  }

  it("falta variável → JobConfigError (handler responde misconfigured)", async () => {
    const env = await vapidEnv();
    const run = createJobFromEnv((name) => (name === "VAPID_PRIVATE_KEY" ? undefined : env[name as keyof typeof env]));
    await expect(run()).rejects.toThrow(JobConfigError);

    const badKey = createJobFromEnv((name) => (name === "VAPID_PRIVATE_KEY" ? "AAAA" : env[name as keyof typeof env]));
    await expect(badKey()).rejects.toThrow(JobConfigError);
  });

  it("busca no banco, envia o push cifrado e grava o marco usando a data da Bahia", async () => {
    const env = await vapidEnv();
    const browser = createECDH("prime256v1");
    browser.generateKeys();
    const userId = "11111111-1111-4111-8111-111111111111";
    const recordId = "33333333-3333-4333-8333-333333333333";
    const calls: string[] = [];

    const fetchImpl = (async (input: string | URL | Request, init: RequestInit = {}) => {
      const url = new URL(String(input));
      const method = init.method ?? "GET";
      calls.push(`${method} ${url.hostname}${url.pathname}`);
      if (url.hostname === "fcm.googleapis.com") return new Response(null, { status: 201 });
      if (url.pathname === "/rest/v1/nfe_records") {
        expect(url.searchParams.getAll("due_date")).toEqual(["gt.2026-11-25", "lte.2027-02-23"]);
        return Response.json([{ id: recordId, user_id: userId, due_date: "2026-12-02", label: "Soja" }]);
      }
      if (url.pathname === "/rest/v1/nfe_alert_logs" && method === "GET") return Response.json([]);
      if (url.pathname === "/rest/v1/push_subscriptions") {
        return Response.json([
          {
            id: "44444444-4444-4444-8444-444444444444",
            user_id: userId,
            endpoint: "https://fcm.googleapis.com/fcm/send/abc",
            p256dh: base64UrlEncode(browser.getPublicKey()),
            auth: base64UrlEncode(crypto.getRandomValues(new Uint8Array(16))),
          },
        ]);
      }
      if (url.pathname === "/rest/v1/nfe_alert_logs" && method === "POST") {
        expect(JSON.parse(String(init.body))).toEqual([{ nfe_record_id: recordId, milestone: 7 }]);
        return Response.json([{ id: "55555555-5555-4555-8555-555555555555" }], { status: 201 });
      }
      return new Response("not found", { status: 404 });
    }) as typeof fetch;

    // 02:30 UTC de 26/11 ainda é 25/11 em America/Bahia.
    const run = createJobFromEnv((name) => env[name as keyof typeof env], {
      fetchImpl,
      now: () => new Date("2026-11-26T02:30:00Z"),
    });
    expect(await run()).toEqual({ evaluated: 1, sent: 1, logged: 1, expiredRemoved: 0, failed: 0 });
    expect(calls).toEqual([
      "GET abc.supabase.co/rest/v1/nfe_records",
      "GET abc.supabase.co/rest/v1/nfe_alert_logs",
      "GET abc.supabase.co/rest/v1/push_subscriptions",
      "POST fcm.googleapis.com/fcm/send/abc",
      "POST abc.supabase.co/rest/v1/nfe_alert_logs",
    ]);
  });
});
