/**
 * CPF e CNPJ do Produtor, validados 100% offline pelos dígitos verificadores
 * (mesmo estilo do validador de chNFe). Aceita com ou sem máscara e devolve só dígitos.
 */

export type CpfCnpjKind = "cpf" | "cnpj";

export type CpfCnpjFailureReason =
  | "empty"
  | "invalid_characters"
  | "invalid_length"
  | "cpf_length"
  | "cnpj_length"
  | "repeated_digits"
  | "invalid_check_digit";

export type ParseCpfCnpjResult =
  | { ok: true; digits: string; kind: CpfCnpjKind }
  | { ok: false; reason: CpfCnpjFailureReason };

export const CPF_CNPJ_MESSAGES: Record<CpfCnpjFailureReason, string> = {
  empty: "Informe seu CPF ou CNPJ.",
  invalid_characters: "Use só números (pontos, traços e barra são aceitos).",
  invalid_length: "O CPF tem 11 números e o CNPJ tem 14. Confira o que foi digitado.",
  cpf_length: "O CPF tem 11 números. Confira o que foi digitado (se é empresa, escolha CNPJ).",
  cnpj_length: "O CNPJ tem 14 números. Confira o que foi digitado (se é pessoa física, escolha CPF).",
  repeated_digits: "Este CPF/CNPJ não é válido. Confira os números.",
  invalid_check_digit: "Este CPF/CNPJ não é válido: algum número está errado. Confira na nota fiscal ou no documento.",
};

/** Entrada com dígitos e separadores comuns de máscara (espaço, ponto, hífen, barra). */
const MASKED_PATTERN = /^[\d\s.\-/]+$/;

/** Dígito verificador módulo 11 (regra da Receita: resto < 2 → 0, senão 11 − resto). */
function mod11(digits: string, weights: readonly number[]): number {
  let sum = 0;
  for (let i = 0; i < weights.length; i++) sum += Number(digits[i]) * (weights[i] ?? 0);
  const rest = sum % 11;
  return rest < 2 ? 0 : 11 - rest;
}

const CPF_WEIGHTS_1 = [10, 9, 8, 7, 6, 5, 4, 3, 2] as const;
const CPF_WEIGHTS_2 = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2] as const;
const CNPJ_WEIGHTS_1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] as const;
const CNPJ_WEIGHTS_2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] as const;

function hasValidCheckDigits(digits: string, kind: CpfCnpjKind): boolean {
  const [w1, w2] = kind === "cpf" ? [CPF_WEIGHTS_1, CPF_WEIGHTS_2] : [CNPJ_WEIGHTS_1, CNPJ_WEIGHTS_2];
  const first = mod11(digits, w1);
  const second = mod11(digits.slice(0, w1.length) + String(first), w2);
  return digits.endsWith(`${first}${second}`);
}

export const CPF_CNPJ_DIGITS: Record<CpfCnpjKind, number> = { cpf: 11, cnpj: 14 };

/**
 * Valida CPF (11) ou CNPJ (14) com ou sem máscara. Com `expected` (a opção
 * escolhida na tela), o tamanho precisa ser o daquele documento.
 */
export function parseCpfCnpj(rawInput: string, expected?: CpfCnpjKind): ParseCpfCnpjResult {
  const input = rawInput.trim();
  if (input === "") return { ok: false, reason: "empty" };
  if (!MASKED_PATTERN.test(input)) return { ok: false, reason: "invalid_characters" };

  const digits = input.replace(/\D/g, "");
  if (expected && digits.length !== CPF_CNPJ_DIGITS[expected]) {
    return { ok: false, reason: expected === "cpf" ? "cpf_length" : "cnpj_length" };
  }
  const kind: CpfCnpjKind | null = digits.length === 11 ? "cpf" : digits.length === 14 ? "cnpj" : null;
  if (!kind) return { ok: false, reason: "invalid_length" };
  if (/^(\d)\1+$/.test(digits)) return { ok: false, reason: "repeated_digits" };
  if (!hasValidCheckDigits(digits, kind)) return { ok: false, reason: "invalid_check_digit" };
  return { ok: true, digits, kind };
}

/** Só dígitos → `000.000.000-00` ou `00.000.000/0000-00`. Outro tamanho volta como veio. */
export function formatCpfCnpj(digits: string): string {
  if (/^\d{11}$/.test(digits)) return digits.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
  if (/^\d{14}$/.test(digits)) return digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  return digits;
}

/** Tamanho do campo já mascarado: CPF `000.000.000-00`, CNPJ `00.000.000/0000-00`. */
export const CPF_CNPJ_MASKED_LENGTH: Record<CpfCnpjKind, number> = { cpf: 14, cnpj: 18 };

export const CPF_CNPJ_PLACEHOLDER: Record<CpfCnpjKind, string> = {
  cpf: "000.000.000-00",
  cnpj: "00.000.000/0000-00",
};

/** Máscara enquanto digita, do documento escolhido: descarta o que não é número e limita o tamanho. */
export function maskCpfCnpjInput(raw: string, kind: CpfCnpjKind): string {
  const d = raw.replace(/\D/g, "").slice(0, CPF_CNPJ_DIGITS[kind]);
  const parts: [string, string][] =
    kind === "cpf"
      ? [
          ["", d.slice(0, 3)],
          [".", d.slice(3, 6)],
          [".", d.slice(6, 9)],
          ["-", d.slice(9, 11)],
        ]
      : [
          ["", d.slice(0, 2)],
          [".", d.slice(2, 5)],
          [".", d.slice(5, 8)],
          ["/", d.slice(8, 12)],
          ["-", d.slice(12, 14)],
        ];
  return parts.reduce((out, [separator, chunk]) => (chunk ? out + (out ? separator : "") + chunk : out), "");
}

/** Opção que já vem marcada: a do documento salvo (14 dígitos = CNPJ); sem nada, CPF. */
export function cpfCnpjKindOf(digits: string | null | undefined): CpfCnpjKind {
  return digits?.replace(/\D/g, "").length === 14 ? "cnpj" : "cpf";
}

/** Valor do formulário → tipo escolhido (qualquer outra coisa vira CPF). */
export function readCpfCnpjKind(value: unknown): CpfCnpjKind {
  return value === "cnpj" ? "cnpj" : "cpf";
}
