import { z } from "zod";
import { findMunicipality } from "./admin-view";

/**
 * CEP no formulário de RI: máscara `00000-000` e busca do endereço no ViaCEP
 * (https://viacep.com.br — público, sem chave, com CORS). Só ajuda a
 * preencher município e endereço; o CEP não é gravado (sem coluna no banco).
 *
 * Por que um serviço externo: não existe base de CEPs que caiba no app
 * (centenas de milhares de registros). O painel `/admin` já é online.
 */

const VIACEP_URL = "https://viacep.com.br/ws";
const DEFAULT_TIMEOUT_MS = 6000;
/** Limite do campo `address` em `createReceivingEventSchema`. */
const ADDRESS_MAX = 200;

export interface CepAddress {
  cep: string;
  street: string;
  district: string;
  city: string;
  uf: string;
}

export type CepFailure = "invalid" | "not_found" | "unavailable" | "aborted";
export type CepLookupResult = { ok: true; address: CepAddress } | { ok: false; reason: CepFailure };

export const CEP_MESSAGES = {
  hint: "Digite o CEP para preencher município e endereço.",
  searching: "Buscando endereço…",
  offline: "Sem internet: digite o endereço.",
  filled: "Endereço preenchido pelo CEP. Confira e acrescente o número.",
  invalid: "CEP inválido. Confira os 8 números.",
  not_found: "CEP não encontrado. Confira os números ou digite o endereço.",
  unavailable: "Não deu para buscar o CEP agora. Digite o endereço.",
  cityOnly: (city: string) => `CEP geral de ${city}: digite a rua e o número.`,
  filledCityUnmatched: (city: string) =>
    `Endereço preenchido, mas "${city}" não está na lista: escolha o município e acrescente o número.`,
  cityOnlyUnmatched: (city: string) =>
    `CEP geral de "${city}", que não está na lista: escolha o município e digite o endereço.`,
  outsideBahia: (city: string, uf: string) => `Este CEP é de ${city}-${uf}, fora da Bahia.`,
} as const;

/** Só os dígitos, no máximo 8. */
export function cepDigits(value: string): string {
  return value.replace(/\D/g, "").slice(0, 8);
}

/** Máscara enquanto digita: `45600075` → `45600-075`. */
export function formatCep(value: string): string {
  const digits = cepDigits(value);
  return digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
}

const text = z.string().transform((value) => value.trim());
const viaCepAddressSchema = z.object({
  cep: text,
  logradouro: text.optional().default(""),
  bairro: text.optional().default(""),
  localidade: text.pipe(z.string().min(1)),
  uf: text.pipe(z.string().length(2)),
});
const viaCepErrorSchema = z.object({ erro: z.union([z.literal(true), z.literal("true")]) });

/** Corpo do ViaCEP → endereço. `{ "erro": true }` = CEP que não existe. */
export function parseViaCep(json: unknown): CepLookupResult {
  if (viaCepErrorSchema.safeParse(json).success) return { ok: false, reason: "not_found" };
  const parsed = viaCepAddressSchema.safeParse(json);
  if (!parsed.success) return { ok: false, reason: "unavailable" };
  const { cep, logradouro, bairro, localidade, uf } = parsed.data;
  return { ok: true, address: { cep, street: logradouro, district: bairro, city: localidade, uf: uf.toUpperCase() } };
}

interface LookupOptions {
  fetch?: (url: string, init?: RequestInit) => Promise<Response>;
  signal?: AbortSignal;
  timeoutMs?: number;
}

/** Busca o CEP no ViaCEP sem mandar cookies nem a URL do painel (referrer). */
export async function lookupCep(value: string, options: LookupOptions = {}): Promise<CepLookupResult> {
  const digits = cepDigits(value);
  if (digits.length !== 8 || /^0{8}$/.test(digits)) return { ok: false, reason: "invalid" };

  const fetchImpl = options.fetch ?? ((url, init) => globalThis.fetch(url, init));
  const controller = new AbortController();
  const abortFromCaller = () => controller.abort();
  options.signal?.addEventListener("abort", abortFromCaller, { once: true });
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? DEFAULT_TIMEOUT_MS);

  try {
    const response = await fetchImpl(`${VIACEP_URL}/${digits}/json/`, {
      signal: controller.signal,
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
    if (response.status === 400) return { ok: false, reason: "invalid" };
    if (!response.ok) return { ok: false, reason: "unavailable" };
    return parseViaCep(await response.json());
  } catch {
    return { ok: false, reason: options.signal?.aborted ? "aborted" : "unavailable" };
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", abortFromCaller);
  }
}

export interface CepFormFill {
  kind: "street" | "city_only" | "outside_bahia";
  /** Nome oficial da lista, ou `null` se não casar (não mexe no campo). */
  municipality: string | null;
  /** "Rua, Bairro", ou `null` para não mexer no endereço. */
  address: string | null;
  /** Posição do cursor no endereço: logo depois da rua, para digitar o número. */
  cursor: number;
  message: string;
}

/** O que preencher no formulário de RI a partir do endereço do CEP. */
export function cepToForm(address: CepAddress, municipalities: readonly string[]): CepFormFill {
  if (address.uf !== "BA") {
    return { kind: "outside_bahia", municipality: null, address: null, cursor: 0, message: CEP_MESSAGES.outsideBahia(address.city, address.uf) };
  }
  const municipality = findMunicipality(municipalities, address.city);
  if (!address.street) {
    const message = municipality ? CEP_MESSAGES.cityOnly(address.city) : CEP_MESSAGES.cityOnlyUnmatched(address.city);
    return { kind: "city_only", municipality, address: null, cursor: 0, message };
  }
  const full = [address.street, address.district].filter(Boolean).join(", ").slice(0, ADDRESS_MAX);
  return {
    kind: "street",
    municipality,
    address: full,
    cursor: Math.min(address.street.length, full.length),
    message: municipality ? CEP_MESSAGES.filled : CEP_MESSAGES.filledCityUnmatched(address.city),
  };
}

/**
 * Endereço do formulário depois do CEP. Um CEP geral (sem rua) apaga o
 * endereço que veio de um CEP anterior — seria a rua de outra cidade —, mas
 * nunca o que foi digitado à mão.
 */
export function nextAddress(current: string, fill: CepFormFill, previousCepStreet: string | null): string {
  if (fill.address !== null) return fill.address;
  if (fill.kind === "city_only" && previousCepStreet && current.startsWith(previousCepStreet)) return "";
  return current;
}
