import { describe, expect, it } from "vitest";
import { extractChNFe, parseChNFe, validateChNFeCheckDigit } from "./nfe";

// Chave sintética da Bahia (cUF 29), nov/2024, modelo 55, série 1, nº 123, DV = 7.
const VALID_KEY = "29241112345678000195550010000001231123456787";

/** Troca o trecho [start, start+value.length) da chave. */
function patch(key: string, start: number, value: string): string {
  return key.slice(0, start) + value + key.slice(start + value.length);
}

describe("validateChNFeCheckDigit", () => {
  it("aceita DV correto", () => {
    expect(validateChNFeCheckDigit(VALID_KEY)).toBe(true);
  });

  it("rejeita DV incorreto", () => {
    expect(validateChNFeCheckDigit(patch(VALID_KEY, 43, "8"))).toBe(false);
  });

  it("rejeita tamanho incorreto ou não numérico", () => {
    expect(validateChNFeCheckDigit(VALID_KEY.slice(0, 43))).toBe(false);
    expect(validateChNFeCheckDigit(`${VALID_KEY.slice(0, 43)}X`)).toBe(false);
  });
});

describe("extractChNFe", () => {
  it("chave pura", () => {
    expect(extractChNFe(VALID_KEY)).toBe(VALID_KEY);
  });

  it("chave com espaços e hífens (como impressa na DANFE)", () => {
    const formatted = VALID_KEY.match(/.{1,4}/g)!.join(" ");
    expect(extractChNFe(formatted)).toBe(VALID_KEY);
    expect(extractChNFe(` ${VALID_KEY.match(/.{1,4}/g)!.join("-")} `)).toBe(VALID_KEY);
  });

  it("URL de QR Code com p=<chave>|...", () => {
    const url = `https://nfe.sefaz.ba.gov.br/servicos/nfce/qrcode.aspx?p=${VALID_KEY}|2|1|1|A1B2C3D4E5`;
    expect(extractChNFe(url)).toBe(VALID_KEY);
  });

  it("URL de QR Code com chNFe=<chave>", () => {
    const url = `https://www.sefaz.ba.gov.br/nfce/consulta?chNFe=${VALID_KEY}&nVersao=100`;
    expect(extractChNFe(url)).toBe(VALID_KEY);
  });

  it("retorna null sem chave reconhecível", () => {
    expect(extractChNFe("")).toBeNull();
    expect(extractChNFe("123")).toBeNull();
    expect(extractChNFe("texto qualquer")).toBeNull();
    expect(extractChNFe(`${VALID_KEY}1`)).toBeNull();
  });
});

describe("parseChNFe", () => {
  it("decompõe uma chave válida da Bahia", () => {
    const result = parseChNFe(VALID_KEY);
    expect(result).toEqual({
      ok: true,
      data: {
        chNFe: VALID_KEY,
        ufCode: "29",
        year: 2024,
        month: 11,
        cnpj: "12345678000195",
        model: "55",
        series: 1,
        number: 123,
      },
    });
  });

  it("aceita a URL do QR Code diretamente", () => {
    const result = parseChNFe(`https://x.ba.gov.br/qrcode?p=${VALID_KEY}|2|1|1|ABC`);
    expect(result.ok).toBe(true);
  });

  it("rejeita DV incorreto", () => {
    expect(parseChNFe(patch(VALID_KEY, 43, "0"))).toEqual({ ok: false, reason: "invalid_check_digit" });
  });

  it.each(["00", "13"])("rejeita mês %s", (month) => {
    expect(parseChNFe(patch(VALID_KEY, 4, month))).toEqual({ ok: false, reason: "invalid_month" });
  });

  it("rejeita modelo diferente de 55/65", () => {
    expect(parseChNFe(patch(VALID_KEY, 20, "57"))).toEqual({ ok: false, reason: "invalid_model" });
  });

  it("rejeita tamanho incorreto", () => {
    expect(parseChNFe(VALID_KEY.slice(0, 43))).toEqual({ ok: false, reason: "invalid_format" });
    expect(parseChNFe(`${VALID_KEY}0`)).toEqual({ ok: false, reason: "invalid_format" });
  });
});
