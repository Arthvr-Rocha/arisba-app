import { describe, expect, it } from "vitest";
import { IN_CHUNK_SIZE, PAGE_SIZE, SupabaseRestError, createRestAlertsRepository } from "./alerts-repository.ts";

interface Captured {
  url: URL;
  method: string;
  headers: Headers;
  body: string | null;
}

function fakeFetch(respond: (request: Captured) => Response | Promise<Response>) {
  const requests: Captured[] = [];
  const fetchImpl = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const captured: Captured = {
      url: new URL(String(input)),
      method: init.method ?? "GET",
      headers: new Headers(init.headers),
      body: typeof init.body === "string" ? init.body : null,
    };
    requests.push(captured);
    return respond(captured);
  }) as typeof fetch;
  return { fetchImpl, requests };
}

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const LEGACY_JWT = "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.assinatura";

function uuid(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
}

describe("createRestAlertsRepository", () => {
  it("lista candidatas: active, janela de datas, colunas mínimas e chave legada no Authorization", async () => {
    const { fetchImpl, requests } = fakeFetch(() => jsonResponse([]));
    const repo = createRestAlertsRepository({ supabaseUrl: "https://abc.supabase.co/", serviceKey: LEGACY_JWT, fetchImpl });
    await repo.listCandidateRecords("2026-11-25", "2027-02-23");

    const request = requests[0];
    expect(request ? `${request.url.origin}${request.url.pathname}` : "").toBe("https://abc.supabase.co/rest/v1/nfe_records");
    const params = request?.url.searchParams;
    expect(params?.get("select")).toBe("id,user_id,due_date,label");
    expect(params?.get("status")).toBe("eq.active");
    expect(params?.getAll("due_date")).toEqual(["gt.2026-11-25", "lte.2027-02-23"]);
    expect(params?.get("limit")).toBe(String(PAGE_SIZE));
    expect(request?.headers.get("apikey")).toBe(LEGACY_JWT);
    expect(request?.headers.get("authorization")).toBe(`Bearer ${LEGACY_JWT}`);
  });

  it("chave nova sb_secret_… vai só no apikey", async () => {
    const { fetchImpl, requests } = fakeFetch(() => jsonResponse([]));
    const repo = createRestAlertsRepository({ supabaseUrl: "https://abc.supabase.co", serviceKey: "sb_secret_abc123", fetchImpl });
    await repo.listCandidateRecords("2026-11-25", "2027-02-23");
    expect(requests[0]?.headers.get("apikey")).toBe("sb_secret_abc123");
    expect(requests[0]?.headers.has("authorization")).toBe(false);
  });

  it("pagina até a última página incompleta", async () => {
    const full = Array.from({ length: PAGE_SIZE }, (_, i) => ({ id: uuid(i) }));
    const { fetchImpl, requests } = fakeFetch((request) =>
      jsonResponse(request.url.searchParams.get("offset") === "0" ? full : [{ id: uuid(99_999) }]),
    );
    const repo = createRestAlertsRepository({ supabaseUrl: "https://abc.supabase.co", serviceKey: "sb_secret_x", fetchImpl });
    const rows = await repo.listCandidateRecords("2026-11-25", "2027-02-23");
    expect(rows).toHaveLength(PAGE_SIZE + 1);
    expect(requests.map((r) => r.url.searchParams.get("offset"))).toEqual(["0", String(PAGE_SIZE)]);
  });

  it("logs e inscrições em blocos de ids (in.(...))", async () => {
    const { fetchImpl, requests } = fakeFetch(() => jsonResponse([]));
    const repo = createRestAlertsRepository({ supabaseUrl: "https://abc.supabase.co", serviceKey: "sb_secret_x", fetchImpl });
    const ids = Array.from({ length: IN_CHUNK_SIZE + 1 }, (_, i) => uuid(i));
    await repo.listAlertLogs(ids);
    await repo.listSubscriptions([uuid(1)]);

    expect(requests).toHaveLength(3);
    expect(requests[0]?.url.searchParams.get("nfe_record_id")).toBe(`in.(${ids.slice(0, IN_CHUNK_SIZE).join(",")})`);
    expect(requests[1]?.url.searchParams.get("nfe_record_id")).toBe(`in.(${ids[IN_CHUNK_SIZE]})`);
    expect(requests[2]?.url.pathname).toBe("/rest/v1/push_subscriptions");
    expect(requests[2]?.url.searchParams.get("select")).toBe("id,user_id,endpoint,p256dh,auth");
    expect(requests[2]?.url.searchParams.get("user_id")).toBe(`in.(${uuid(1)})`);
  });

  it("nenhuma chamada com lista vazia", async () => {
    const { fetchImpl, requests } = fakeFetch(() => jsonResponse([]));
    const repo = createRestAlertsRepository({ supabaseUrl: "https://abc.supabase.co", serviceKey: "sb_secret_x", fetchImpl });
    expect(await repo.listAlertLogs([])).toEqual([]);
    expect(await repo.insertAlertLogs([])).toBe(0);
    expect(requests).toHaveLength(0);
  });

  it("recusa ids que não são uuid (sem injeção no filtro)", async () => {
    const { fetchImpl, requests } = fakeFetch(() => jsonResponse([]));
    const repo = createRestAlertsRepository({ supabaseUrl: "https://abc.supabase.co", serviceKey: "sb_secret_x", fetchImpl });
    await expect(repo.listSubscriptions(["x),or=(id.neq.0"])).rejects.toThrow(RangeError);
    await expect(repo.deleteSubscription("1 or 1=1")).rejects.toThrow(RangeError);
    await expect(repo.listCandidateRecords("ontem", "2027-01-01")).rejects.toThrow(RangeError);
    expect(requests).toHaveLength(0);
  });

  it("apaga inscrição pelo id", async () => {
    const { fetchImpl, requests } = fakeFetch(() => new Response(null, { status: 204 }));
    const repo = createRestAlertsRepository({ supabaseUrl: "https://abc.supabase.co", serviceKey: "sb_secret_x", fetchImpl });
    await repo.deleteSubscription(uuid(7));
    expect(requests[0]?.method).toBe("DELETE");
    expect(requests[0]?.url.searchParams.get("id")).toBe(`eq.${uuid(7)}`);
  });

  it("grava logs com ON CONFLICT DO NOTHING e conta só as linhas novas", async () => {
    const { fetchImpl, requests } = fakeFetch(() => jsonResponse([{ id: uuid(100) }], 201));
    const repo = createRestAlertsRepository({ supabaseUrl: "https://abc.supabase.co", serviceKey: "sb_secret_x", fetchImpl });
    const inserted = await repo.insertAlertLogs([
      { nfe_record_id: uuid(1), milestone: 30 },
      { nfe_record_id: uuid(2), milestone: 7 },
    ]);
    expect(inserted).toBe(1);
    const request = requests[0];
    expect(request?.method).toBe("POST");
    expect(request?.url.searchParams.get("on_conflict")).toBe("nfe_record_id,milestone");
    expect(request?.headers.get("prefer")).toBe("resolution=ignore-duplicates,return=representation");
    expect(JSON.parse(request?.body ?? "[]")).toEqual([
      { nfe_record_id: uuid(1), milestone: 30 },
      { nfe_record_id: uuid(2), milestone: 7 },
    ]);
  });

  it("erro HTTP vira SupabaseRestError sem vazar a query", async () => {
    const { fetchImpl } = fakeFetch(() => jsonResponse({ message: "permission denied" }, 401));
    const repo = createRestAlertsRepository({ supabaseUrl: "https://abc.supabase.co", serviceKey: "sb_secret_x", fetchImpl });
    const error = await repo.listCandidateRecords("2026-11-25", "2027-02-23").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SupabaseRestError);
    expect((error as SupabaseRestError).status).toBe(401);
    expect((error as Error).message).toBe("Supabase REST 401 em nfe_records");
  });
});
