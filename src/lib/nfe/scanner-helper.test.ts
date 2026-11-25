import { describe, expect, it } from "vitest";
import { buildEmissionDate, emissionDayOptions, interpretScannedNfe } from "./scanner-helper";

// Chave sintética válida: BA (29), nov/2024, modelo 55, DV 7.
const KEY = "29241112345678000195550010000001231123456787";

describe("interpretScannedNfe", () => {
  it("lê a URL do QR Code da SEFAZ (p=chave|...)", () => {
    const result = interpretScannedNfe(
      `https://nfe.sefaz.ba.gov.br/servicos/nfce/qrcode.aspx?p=${KEY}|2|1|1|A1B2C3D4E5F6`,
    );
    expect(result).toEqual({
      ok: true,
      chNFe: KEY,
      ufCode: "29",
      model: "55",
      suggestedYear: 2024,
      suggestedMonth: "11",
    });
  });

  it("lê o código de barras de 44 dígitos (Code 128 da DANFE)", () => {
    expect(interpretScannedNfe(KEY)).toMatchObject({ ok: true, chNFe: KEY });
  });

  it("sugere ano/mês com 2 dígitos a partir de AAMM", () => {
    // Troca AAMM para 2608 e recalcula o DV para manter a chave válida.
    const base = `292608${KEY.slice(6, 43)}`;
    let sum = 0;
    let weight = 2;
    for (let i = base.length - 1; i >= 0; i--) {
      sum += Number(base[i]) * weight;
      weight = weight === 9 ? 2 : weight + 1;
    }
    const remainder = sum % 11;
    const key = `${base}${remainder < 2 ? 0 : 11 - remainder}`;
    expect(interpretScannedNfe(key)).toMatchObject({ ok: true, suggestedYear: 2026, suggestedMonth: "08" });
  });

  it.each([
    ["https://www.instagram.com/arisba"],
    ["WIFI:S:Fazenda;T:WPA;P:12345678;;"],
    ["7891234567895"],
    [""],
  ])("rejeita QR Code/código aleatório %j com mensagem em pt-BR", (text) => {
    const result = interpretScannedNfe(text);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/Nota Fiscal/);
  });

  it("dígito verificador errado pede nova leitura", () => {
    const result = interpretScannedNfe(`${KEY.slice(0, 43)}0`);
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.message).toMatch(/Tente de novo/);
  });
});

describe("buildEmissionDate / emissionDayOptions", () => {
  it("monta a data e rejeita dia inexistente", () => {
    expect(buildEmissionDate(2024, "02", 29)).toBe("2024-02-29");
    expect(buildEmissionDate(2025, "02", 29)).toBeNull();
  });

  it("lista todos os dias de um mês passado", () => {
    expect(emissionDayOptions(2024, "02", "2026-11-24")).toHaveLength(29);
    expect(emissionDayOptions(2025, "11", "2026-11-24")).toHaveLength(30);
  });

  it("no mês atual, não passa de hoje; mês futuro → vazio", () => {
    expect(emissionDayOptions(2026, "11", "2026-11-24").at(-1)).toBe(24);
    expect(emissionDayOptions(2026, "12", "2026-11-24")).toEqual([]);
  });
});
