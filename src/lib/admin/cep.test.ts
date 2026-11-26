import { describe, expect, it, vi } from "vitest";
import { BAHIA_MUNICIPALITIES } from "@/domain/bahia-municipalities";
import { CEP_MESSAGES, cepDigits, cepToForm, formatCep, lookupCep, nextAddress, parseViaCep, type CepAddress } from "./cep";

const VIACEP_ITABUNA = {
  cep: "45600-075",
  logradouro: " Avenida do Cinquentenário ",
  complemento: "",
  unidade: "",
  bairro: "Centro",
  localidade: "Itabuna",
  uf: "BA",
  estado: "Bahia",
  regiao: "Nordeste",
  ibge: "2914802",
  gia: "",
  ddd: "73",
  siafi: "3597",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("máscara de CEP", () => {
  it("só dígitos, no máximo 8", () => {
    expect(cepDigits("45.600-075")).toBe("45600075");
    expect(cepDigits("45600075999")).toBe("45600075");
    expect(cepDigits("abc")).toBe("");
  });

  it("formata 00000-000 enquanto digita", () => {
    expect(formatCep("4")).toBe("4");
    expect(formatCep("45600")).toBe("45600");
    expect(formatCep("456000")).toBe("45600-0");
    expect(formatCep("45600075")).toBe("45600-075");
    expect(formatCep("45.600-0751")).toBe("45600-075");
    expect(formatCep("")).toBe("");
  });
});

describe("parseViaCep", () => {
  it("resposta completa: apara os textos", () => {
    expect(parseViaCep(VIACEP_ITABUNA)).toEqual({
      ok: true,
      address: { cep: "45600-075", street: "Avenida do Cinquentenário", district: "Centro", city: "Itabuna", uf: "BA" },
    });
  });

  it("CEP geral do município (sem rua e bairro)", () => {
    const result = parseViaCep({ cep: "45690-000", logradouro: "", bairro: "", localidade: "Una", uf: "BA" });
    expect(result).toEqual({ ok: true, address: { cep: "45690-000", street: "", district: "", city: "Una", uf: "BA" } });
  });

  it("erro do ViaCEP (boolean ou texto) = não encontrado", () => {
    expect(parseViaCep({ erro: true })).toEqual({ ok: false, reason: "not_found" });
    expect(parseViaCep({ erro: "true" })).toEqual({ ok: false, reason: "not_found" });
  });

  it("formato inesperado = serviço indisponível", () => {
    expect(parseViaCep(null)).toEqual({ ok: false, reason: "unavailable" });
    expect(parseViaCep({ cep: "45600-075" })).toEqual({ ok: false, reason: "unavailable" });
    expect(parseViaCep("<html>")).toEqual({ ok: false, reason: "unavailable" });
  });
});

describe("lookupCep", () => {
  it("consulta o ViaCEP sem cookies nem referrer", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(VIACEP_ITABUNA));
    const result = await lookupCep("45600-075", { fetch: fetchMock });
    expect(result.ok && result.address.city).toBe("Itabuna");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://viacep.com.br/ws/45600075/json/");
    expect(init).toMatchObject({ credentials: "omit", referrerPolicy: "no-referrer" });
  });

  it("CEP incompleto ou zerado: nem consulta", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(VIACEP_ITABUNA));
    expect(await lookupCep("4560-07", { fetch: fetchMock })).toEqual({ ok: false, reason: "invalid" });
    expect(await lookupCep("00000-000", { fetch: fetchMock })).toEqual({ ok: false, reason: "invalid" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("HTTP 400 = inválido; 5xx ou falha de rede = indisponível", async () => {
    expect(await lookupCep("45600075", { fetch: async () => new Response("", { status: 400 }) })).toEqual({ ok: false, reason: "invalid" });
    expect(await lookupCep("45600075", { fetch: async () => new Response("", { status: 503 }) })).toEqual({ ok: false, reason: "unavailable" });
    expect(
      await lookupCep("45600075", {
        fetch: async () => {
          throw new TypeError("Failed to fetch");
        },
      }),
    ).toEqual({ ok: false, reason: "unavailable" });
  });

  it("não encontrado vem do corpo da resposta", async () => {
    expect(await lookupCep("45699999", { fetch: async () => jsonResponse({ erro: "true" }) })).toEqual({ ok: false, reason: "not_found" });
  });

  it("demorou demais = indisponível; cancelado por quem chamou = aborted", async () => {
    const waitForAbort = (_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
      });
    expect(await lookupCep("45600075", { fetch: waitForAbort, timeoutMs: 5 })).toEqual({ ok: false, reason: "unavailable" });

    const controller = new AbortController();
    const pending = lookupCep("45600075", { fetch: waitForAbort, signal: controller.signal, timeoutMs: 5000 });
    controller.abort();
    expect(await pending).toEqual({ ok: false, reason: "aborted" });
  });
});

describe("cepToForm", () => {
  const address = (overrides: Partial<CepAddress> = {}): CepAddress => ({
    cep: "45600-075",
    street: "Avenida do Cinquentenário",
    district: "Centro",
    city: "Itabuna",
    uf: "BA",
    ...overrides,
  });

  it("rua + bairro e município oficial da lista; cursor logo após a rua (para o número)", () => {
    expect(cepToForm(address(), BAHIA_MUNICIPALITIES)).toEqual({
      kind: "street",
      municipality: "Itabuna",
      address: "Avenida do Cinquentenário, Centro",
      cursor: "Avenida do Cinquentenário".length,
      message: CEP_MESSAGES.filled,
    });
  });

  it("acento/caixa diferentes ainda casam com o nome oficial", () => {
    expect(cepToForm(address({ city: "ILHEUS" }), BAHIA_MUNICIPALITIES).municipality).toBe("Ilhéus");
  });

  it("rua sem bairro", () => {
    expect(cepToForm(address({ district: "" }), BAHIA_MUNICIPALITIES).address).toBe("Avenida do Cinquentenário");
  });

  it("CEP geral do município: só o município, endereço fica para digitar", () => {
    expect(cepToForm(address({ street: "", district: "", city: "Una", cep: "45690-000" }), BAHIA_MUNICIPALITIES)).toEqual({
      kind: "city_only",
      municipality: "Una",
      address: null,
      cursor: 0,
      message: CEP_MESSAGES.cityOnly("Una"),
    });
  });

  it("fora da Bahia: não preenche nada", () => {
    expect(cepToForm(address({ city: "São Paulo", uf: "SP" }), BAHIA_MUNICIPALITIES)).toEqual({
      kind: "outside_bahia",
      municipality: null,
      address: null,
      cursor: 0,
      message: CEP_MESSAGES.outsideBahia("São Paulo", "SP"),
    });
  });

  it("cidade do CEP fora da lista: avisa para escolher o município (não finge sucesso)", () => {
    const street = cepToForm(address({ city: "Cidade Desconhecida" }), BAHIA_MUNICIPALITIES);
    expect(street).toMatchObject({ kind: "street", municipality: null, message: CEP_MESSAGES.filledCityUnmatched("Cidade Desconhecida") });
    expect(street.address).toBe("Avenida do Cinquentenário, Centro");
    const cityOnly = cepToForm(address({ street: "", district: "", city: "Cidade Desconhecida" }), BAHIA_MUNICIPALITIES);
    expect(cityOnly).toMatchObject({ kind: "city_only", municipality: null, message: CEP_MESSAGES.cityOnlyUnmatched("Cidade Desconhecida") });
  });

  it("endereço longo é cortado no limite do schema (200)", () => {
    const filled = cepToForm(address({ street: "R".repeat(190), district: "Bairro Comprido" }), BAHIA_MUNICIPALITIES);
    expect(filled.address).toHaveLength(200);
  });
});

describe("nextAddress", () => {
  const street = cepToForm(
    { cep: "45600-002", street: "Avenida do Cinquentenário", district: "Centro", city: "Itabuna", uf: "BA" },
    BAHIA_MUNICIPALITIES,
  );
  const cityOnly = cepToForm({ cep: "45690-000", street: "", district: "", city: "Una", uf: "BA" }, BAHIA_MUNICIPALITIES);

  it("CEP com rua substitui o endereço", () => {
    expect(nextAddress("Rua antiga, 10", street, null)).toBe("Avenida do Cinquentenário, Centro");
  });

  it("CEP geral apaga o endereço que veio de um CEP anterior (mesmo com o número já digitado)", () => {
    expect(nextAddress("Avenida do Cinquentenário, 1000, Centro", cityOnly, "Avenida do Cinquentenário")).toBe("");
  });

  it("CEP geral mantém o endereço digitado à mão", () => {
    expect(nextAddress("Sindicato Rural, Zona Rural", cityOnly, null)).toBe("Sindicato Rural, Zona Rural");
    expect(nextAddress("Sindicato Rural, Zona Rural", cityOnly, "Avenida do Cinquentenário")).toBe("Sindicato Rural, Zona Rural");
  });
});

describe("mensagens de falha", () => {
  it("têm texto para cada motivo visível", () => {
    expect(CEP_MESSAGES.invalid).toMatch(/8 números/);
    expect(CEP_MESSAGES.not_found).toMatch(/não encontrado/);
    expect(CEP_MESSAGES.unavailable).toMatch(/digite o endereço/i);
  });
});
