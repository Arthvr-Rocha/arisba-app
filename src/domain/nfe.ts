/**
 * Leitura e validação 100% offline da chave de acesso da NF-e (chNFe).
 *
 * Layout da chave (44 dígitos):
 *   cUF(2) AAMM(4) CNPJ(14) mod(2) serie(3) nNF(9) tpEmis(1) cNF(8) cDV(1)
 */

const CHNFE_LENGTH = 44;
const VALID_MODELS = ["55", "65"] as const;

export type NfeModel = (typeof VALID_MODELS)[number];

export interface ChNFeData {
  chNFe: string;
  /** Código IBGE da UF emitente (ex.: "29" = Bahia). */
  ufCode: string;
  /** Ano completo de emissão (2000 + AA). */
  year: number;
  /** Mês de emissão (1..12). */
  month: number;
  cnpj: string;
  model: NfeModel;
  series: number;
  number: number;
}

export type ChNFeFailureReason =
  | "invalid_format"
  | "invalid_month"
  | "invalid_model"
  | "invalid_check_digit";

export type ParseChNFeResult =
  | { ok: true; data: ChNFeData }
  | { ok: false; reason: ChNFeFailureReason };

/** Parâmetro de URL de QR Code: `chNFe=<44>` ou `p=<44>|...`. */
const URL_PARAM_PATTERN = /(?:[?&]|^)(?:chNFe|p)=(\d{44})(?!\d)/i;
/** Entrada composta só de dígitos e separadores comuns (espaço, ponto, hífen, barra). */
const DIGITS_WITH_SEPARATORS_PATTERN = /^[\d\s.\-/]+$/;
/** Sequência isolada de exatamente 44 dígitos dentro de um texto maior. */
const STANDALONE_KEY_PATTERN = /(?<!\d)\d{44}(?!\d)/;

/**
 * Extrai os 44 dígitos da chave a partir de: chave pura, chave formatada
 * (espaços/pontos/hífens) ou URL de QR Code da SEFAZ. Retorna `null` se não achar.
 */
export function extractChNFe(rawInput: string): string | null {
  const input = rawInput.trim();
  if (input === "") return null;

  const fromUrl = URL_PARAM_PATTERN.exec(input);
  if (fromUrl?.[1]) return fromUrl[1];

  if (DIGITS_WITH_SEPARATORS_PATTERN.test(input)) {
    const digits = input.replace(/\D/g, "");
    return digits.length === CHNFE_LENGTH ? digits : null;
  }

  return STANDALONE_KEY_PATTERN.exec(input)?.[0] ?? null;
}

/** Dígito verificador Módulo 11 sobre os 43 primeiros dígitos. */
export function computeChNFeCheckDigit(first43Digits: string): number {
  let sum = 0;
  let weight = 2;
  for (let i = first43Digits.length - 1; i >= 0; i--) {
    sum += Number(first43Digits[i]) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const remainder = sum % 11;
  return remainder === 0 || remainder === 1 ? 0 : 11 - remainder;
}

/** `true` se a chave tem 44 dígitos e o último confere com o Módulo 11. */
export function validateChNFeCheckDigit(chNFe: string): boolean {
  if (!/^\d{44}$/.test(chNFe)) return false;
  return computeChNFeCheckDigit(chNFe.slice(0, 43)) === Number(chNFe[43]);
}

function isNfeModel(value: string): value is NfeModel {
  return (VALID_MODELS as readonly string[]).includes(value);
}

/** Extrai, valida (formato, mês, modelo, DV) e decompõe a chave. */
export function parseChNFe(rawInput: string): ParseChNFeResult {
  const chNFe = extractChNFe(rawInput);
  if (chNFe === null) return { ok: false, reason: "invalid_format" };

  const month = Number(chNFe.slice(4, 6));
  if (month < 1 || month > 12) return { ok: false, reason: "invalid_month" };

  const model = chNFe.slice(20, 22);
  if (!isNfeModel(model)) return { ok: false, reason: "invalid_model" };

  if (!validateChNFeCheckDigit(chNFe)) return { ok: false, reason: "invalid_check_digit" };

  return {
    ok: true,
    data: {
      chNFe,
      ufCode: chNFe.slice(0, 2),
      year: 2000 + Number(chNFe.slice(2, 4)),
      month,
      cnpj: chNFe.slice(6, 20),
      model,
      series: Number(chNFe.slice(22, 25)),
      number: Number(chNFe.slice(25, 34)),
    },
  };
}
