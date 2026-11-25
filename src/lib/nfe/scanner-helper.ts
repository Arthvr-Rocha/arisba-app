import { isValidIsoDate } from "@/domain/deadlines";
import { parseChNFe, type ChNFeFailureReason, type NfeModel } from "@/domain/nfe";

export type ScannedNfe =
  | {
      ok: true;
      chNFe: string;
      ufCode: string;
      model: NfeModel;
      /** Ano completo da emissão, vindo da chave (AAMM). */
      suggestedYear: number;
      /** Mês da emissão com 2 dígitos ("01".."12"). O dia NÃO está na chave. */
      suggestedMonth: string;
    }
  | { ok: false; message: string };

const MESSAGES: Record<ChNFeFailureReason, string> = {
  invalid_format:
    "Este código não é de uma Nota Fiscal. Aponte a câmera para o QR Code ou para o código de barras da DANFE.",
  invalid_month: "A chave lida tem uma data inválida. Tente ler de novo ou digite a chave.",
  invalid_model: "Este código não é de NF-e nem de NFC-e. Confira se é a nota de compra do defensivo.",
  invalid_check_digit: "A leitura saiu com erro. Tente de novo com mais luz e a câmera parada.",
};

/** Interpreta o texto lido pela câmera (URL do QR Code SEFAZ ou código de barras de 44 dígitos). */
export function interpretScannedNfe(rawText: string): ScannedNfe {
  const parsed = parseChNFe(rawText);
  if (!parsed.ok) return { ok: false, message: MESSAGES[parsed.reason] };
  const { chNFe, ufCode, model, year, month } = parsed.data;
  return {
    ok: true,
    chNFe,
    ufCode,
    model,
    suggestedYear: year,
    suggestedMonth: String(month).padStart(2, "0"),
  };
}

/** Monta `YYYY-MM-DD` a partir de ano/mês da chave e do dia confirmado pelo produtor. */
export function buildEmissionDate(year: number, month: string, day: number): string | null {
  const iso = `${String(year).padStart(4, "0")}-${month}-${String(day).padStart(2, "0")}`;
  return isValidIsoDate(iso) ? iso : null;
}

/**
 * Dias que podem ser escolhidos para o mês da chave: todos os dias válidos do
 * mês, sem passar de hoje (America/Bahia). Mês futuro → lista vazia.
 */
export function emissionDayOptions(year: number, month: string, today: string): number[] {
  const days: number[] = [];
  for (let day = 1; day <= 31; day++) {
    const iso = buildEmissionDate(year, month, day);
    if (iso === null) break;
    if (iso > today) break;
    days.push(day);
  }
  return days;
}
