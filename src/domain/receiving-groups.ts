import { z } from "zod";

/**
 * Grupos de Recebimento do Talão da ARISBA (ADR 0001): o que o Check-in
 * registra como recebido. Diferente das Categorias de Embalagem do
 * Agendamento, que são só previsão.
 *
 * - laváveis não contaminadas: material × volume em unidades, ou material em
 *   kg (coluna "Kg" do Talão);
 * - laváveis contaminadas: material em unidades ou em kg (volume em aberto: a
 *   gerente ainda vai confirmar se as colunas sem título do Talão são volume);
 * - não laváveis contaminadas: material, em kg.
 * Peso sempre em kg com até 2 casas.
 *
 * As mesmas regras são conferidas de novo no banco (RPC de Check-in).
 */

export const RECEIVING_GROUPS = ["lavavel_nao_contaminada", "lavavel_contaminada", "nao_lavavel_contaminada"] as const;
export type ReceivingGroup = (typeof RECEIVING_GROUPS)[number];

export const GROUP_MATERIALS = {
  lavavel_nao_contaminada: ["pead", "coex", "metal", "tampas"],
  lavavel_contaminada: ["pead", "coex", "metal"],
  nao_lavavel_contaminada: ["plastico_flexivel", "papelao", "tratamento_sementes"],
} as const satisfies Record<ReceivingGroup, readonly string[]>;

export type ReceivingMaterial = (typeof GROUP_MATERIALS)[ReceivingGroup][number];

/** Volumes do Talão, em litros (chave textual para não depender de ponto flutuante). */
export const RECEIVING_VOLUMES = ["0.3", "0.5", "1", "5", "6", "10", "20", "30", "50"] as const;
export type ReceivingVolume = (typeof RECEIVING_VOLUMES)[number];

export const MAX_UNITS_PER_LINE = 99_999;
export const MAX_KG_PER_LINE = 99_999.99;
export const MAX_LINES = 60;

export const GROUP_LABEL: Record<ReceivingGroup, string> = {
  lavavel_nao_contaminada: "Laváveis não contaminadas",
  lavavel_contaminada: "Laváveis contaminadas",
  nao_lavavel_contaminada: "Não laváveis contaminadas",
};

/** Como cada grupo pode ser medido: laváveis em unidades ou kg; não laváveis só em kg. */
export const GROUP_MEASURES: Record<ReceivingGroup, readonly ("un" | "kg")[]> = {
  lavavel_nao_contaminada: ["un", "kg"],
  lavavel_contaminada: ["un", "kg"],
  nao_lavavel_contaminada: ["kg"],
};

export const MATERIAL_LABEL: Record<ReceivingMaterial, string> = {
  pead: "PEAD",
  coex: "COEX",
  metal: "Metal",
  tampas: "Tampas",
  plastico_flexivel: "Plástico flexível",
  papelao: "Papelão",
  tratamento_sementes: "Tratamento de sementes",
};

/** Aviso do Talão (sem citar a ADAB, D-11). */
export const CONTAMINATED_NOTICE =
  "As embalagens laváveis que estiverem contaminadas ficarão à disposição dos órgãos fiscalizadores.";

/** `"0.3"` → `"0,3 L"`. */
export function volumeLabel(volume: ReceivingVolume): string {
  return `${volume.replace(".", ",")} L`;
}

/** `2.5` → `"2,5"`; `2` → `"2"`. */
export function formatKg(kg: number): string {
  return Number(kg.toFixed(2)).toString().replace(".", ",");
}

type WashableClean = "pead" | "coex" | "metal" | "tampas";
type WashableContaminated = "pead" | "coex" | "metal";

export type ReceivedLine =
  | { group: "lavavel_nao_contaminada"; material: WashableClean; volume: ReceivingVolume; quantity: number }
  | { group: "lavavel_nao_contaminada"; material: WashableClean; kg: number }
  | { group: "lavavel_contaminada"; material: WashableContaminated; quantity: number }
  | { group: "lavavel_contaminada"; material: WashableContaminated; kg: number }
  | { group: "nao_lavavel_contaminada"; material: "plastico_flexivel" | "papelao" | "tratamento_sementes"; kg: number };

/** Linha medida em kg (qualquer grupo). */
export function isKgLine(line: ReceivedLine): line is Extract<ReceivedLine, { kg: number }> {
  return "kg" in line;
}

export const RECEIVING_MESSAGES = {
  empty: "Adicione ao menos uma linha com o que chegou.",
  tooMany: `Use no máximo ${MAX_LINES} linhas.`,
  duplicate: "Esta combinação já está na lista. Some na linha que já existe.",
  quantity: `Use um número inteiro de 1 a ${MAX_UNITS_PER_LINE.toLocaleString("pt-BR")}.`,
  kg: "Use o peso em kg, maior que zero, com até 2 casas (ex.: 2,5).",
} as const;

/** Texto digitado de peso (`"2,5"`, `"02"`, `"1.25"`) → kg. Inválido → `NaN`. */
export function parseKgInput(text: string): number {
  const trimmed = text.trim().replace(",", ".");
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(trimmed)) return Number.NaN;
  const value = Number(trimmed);
  return value > 0 && value <= MAX_KG_PER_LINE ? value : Number.NaN;
}

/** Texto digitado de quantidade → inteiro. Inválido → `NaN`. */
export function parseUnitsInput(text: string): number {
  const trimmed = text.trim();
  if (!/^\d{1,5}$/.test(trimmed)) return Number.NaN;
  const value = Number(trimmed);
  return value >= 1 && value <= MAX_UNITS_PER_LINE ? value : Number.NaN;
}

const units = z
  .number()
  .int(RECEIVING_MESSAGES.quantity)
  .min(1, RECEIVING_MESSAGES.quantity)
  .max(MAX_UNITS_PER_LINE, RECEIVING_MESSAGES.quantity);

const kg = z
  .number()
  .gt(0, RECEIVING_MESSAGES.kg)
  .max(MAX_KG_PER_LINE, RECEIVING_MESSAGES.kg)
  .refine((value) => Math.abs(Math.round(value * 100) - value * 100) < 1e-6, RECEIVING_MESSAGES.kg);

/** Linha em unidades OU em kg (nunca as duas): `quantity` presente decide unidades. */
export const receivedLineSchema = z.union([
  z.object({
    group: z.literal("lavavel_nao_contaminada"),
    material: z.enum(GROUP_MATERIALS.lavavel_nao_contaminada),
    volume: z.enum(RECEIVING_VOLUMES),
    quantity: units,
  }),
  z.object({
    group: z.literal("lavavel_nao_contaminada"),
    material: z.enum(GROUP_MATERIALS.lavavel_nao_contaminada),
    kg,
    quantity: z.undefined().optional(),
  }),
  z.object({
    group: z.literal("lavavel_contaminada"),
    material: z.enum(GROUP_MATERIALS.lavavel_contaminada),
    quantity: units,
  }),
  z.object({
    group: z.literal("lavavel_contaminada"),
    material: z.enum(GROUP_MATERIALS.lavavel_contaminada),
    kg,
    quantity: z.undefined().optional(),
  }),
  z.object({
    group: z.literal("nao_lavavel_contaminada"),
    material: z.enum(GROUP_MATERIALS.nao_lavavel_contaminada),
    kg,
  }),
]);

/** Chave da combinação: grupo + material + volume (unidades) ou "kg". */
export function lineKey(line: ReceivedLine): string {
  const measure = isKgLine(line) ? "kg" : "volume" in line ? line.volume : "un";
  return `${line.group}|${line.material}|${measure}`;
}

export const receivedLinesSchema = z
  .array(receivedLineSchema)
  .min(1, RECEIVING_MESSAGES.empty)
  .max(MAX_LINES, RECEIVING_MESSAGES.tooMany)
  .superRefine((lines, context) => {
    const seen = new Set<string>();
    lines.forEach((line, index) => {
      const key = lineKey(line);
      if (seen.has(key)) context.addIssue({ code: "custom", message: RECEIVING_MESSAGES.duplicate, path: [index] });
      seen.add(key);
    });
  });

/** Por grupo: unidades e kg (kg arredondado em 2 casas). */
export type GroupTotals = Record<ReceivingGroup, { units: number; kg: number }>;

/** Totais por Grupo de Recebimento, separando unidades e kg. */
export function groupTotals(lines: readonly ReceivedLine[]): GroupTotals {
  const cents: Record<ReceivingGroup, { units: number; kg: number }> = {
    lavavel_nao_contaminada: { units: 0, kg: 0 },
    lavavel_contaminada: { units: 0, kg: 0 },
    nao_lavavel_contaminada: { units: 0, kg: 0 },
  };
  for (const line of lines) {
    if (isKgLine(line)) cents[line.group].kg += Math.round(line.kg * 100);
    else cents[line.group].units += line.quantity;
  }
  for (const group of RECEIVING_GROUPS) cents[group].kg /= 100;
  return cents;
}

/** `63 un + 12 kg`, `2,5 kg`, `0 un` — total de um grupo em texto. */
export function describeTotals(group: ReceivingGroup, totals: GroupTotals): string {
  const { units, kg } = totals[group];
  if (!GROUP_MEASURES[group].includes("un")) return `${formatKg(kg)} kg`;
  if (kg > 0 && units > 0) return `${units} un + ${formatKg(kg)} kg`;
  return kg > 0 ? `${formatKg(kg)} kg` : `${units} un`;
}

/** Ordem de exibição: grupo, material e volume na ordem do Talão. */
export function sortLines(lines: readonly ReceivedLine[]): ReceivedLine[] {
  const rank = (line: ReceivedLine) => {
    const group = RECEIVING_GROUPS.indexOf(line.group);
    const material = (GROUP_MATERIALS[line.group] as readonly string[]).indexOf(line.material);
    const volume = isKgLine(line) ? 99 : "volume" in line ? RECEIVING_VOLUMES.indexOf(line.volume) : 0;
    return group * 10_000 + material * 100 + volume;
  };
  return [...lines].sort((a, b) => rank(a) - rank(b));
}

/** Uma linha em texto: `PEAD 1 L — 63 un`, `PEAD — 12 kg`, `Plástico flexível — 2,5 kg`. */
export function describeLine(line: ReceivedLine): string {
  const material = MATERIAL_LABEL[line.material];
  if (isKgLine(line)) return `${material} — ${formatKg(line.kg)} kg`;
  if ("volume" in line) return `${material} ${volumeLabel(line.volume)} — ${line.quantity} un`;
  return `${material} — ${line.quantity} un`;
}

/** Laváveis contaminadas pedem o aviso do Talão no Comprovante. */
export function hasContaminatedWashables(lines: readonly ReceivedLine[]): boolean {
  return lines.some((line) => line.group === "lavavel_contaminada");
}

/** `items` vindos do banco (jsonb) → linhas válidas do Talão; o que não passar no schema fica de fora. */
export function parseReceivedLines(value: unknown): ReceivedLine[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const parsed = receivedLineSchema.safeParse(item);
    return parsed.success ? [parsed.data as ReceivedLine] : [];
  });
}

/** "Devolvido por" do Talão: o Portador, quando informado; senão o Produtor. */
export function deliveredByName(carrierName: string | null | undefined, producerName: string | null | undefined): string {
  return carrierName?.trim() || producerName?.trim() || "Produtor";
}

// ---------------------------------------------------------------------------
// Número do Comprovante
// ---------------------------------------------------------------------------

/** `ARISBA-2026-000123`. */
export function formatReceiptNumber(year: number, sequence: number): string {
  return `ARISBA-${year}-${String(sequence).padStart(6, "0")}`;
}

export const RECEIPT_NUMBER_PATTERN = /^ARISBA-\d{4}-\d{6,}$/;
