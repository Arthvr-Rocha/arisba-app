import { describe, expect, it } from "vitest";
import {
  RECEIVING_MESSAGES,
  deliveredByName,
  describeLine,
  describeTotals,
  formatKg,
  formatReceiptNumber,
  groupTotals,
  hasContaminatedWashables,
  lineKey,
  parseKgInput,
  parseReceivedLines,
  parseUnitsInput,
  receivedLinesSchema,
  sortLines,
  volumeLabel,
  type ReceivedLine,
} from "./receiving-groups";

const pead1L: ReceivedLine = { group: "lavavel_nao_contaminada", material: "pead", volume: "1", quantity: 63 };
const flexivel: ReceivedLine = { group: "nao_lavavel_contaminada", material: "plastico_flexivel", kg: 2 };
const coexContaminada: ReceivedLine = { group: "lavavel_contaminada", material: "coex", quantity: 4 };

describe("receivedLinesSchema", () => {
  it("aceita as linhas do Talão (unidades e kg)", () => {
    const parsed = receivedLinesSchema.safeParse([pead1L, flexivel, coexContaminada]);
    expect(parsed.success).toBe(true);
  });

  it("lista vazia é recusada", () => {
    const parsed = receivedLinesSchema.safeParse([]);
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0]?.message).toBe(RECEIVING_MESSAGES.empty);
  });

  it("mesma combinação duas vezes é recusada; volume diferente pode", () => {
    expect(receivedLinesSchema.safeParse([pead1L, { ...pead1L, quantity: 2 }]).error?.issues[0]?.message).toBe(
      RECEIVING_MESSAGES.duplicate,
    );
    expect(receivedLinesSchema.safeParse([pead1L, { ...pead1L, volume: "5" }]).success).toBe(true);
  });

  it("material precisa ser do grupo (tampas só nas laváveis não contaminadas)", () => {
    expect(receivedLinesSchema.safeParse([{ group: "lavavel_contaminada", material: "tampas", quantity: 1 }]).success).toBe(false);
    expect(receivedLinesSchema.safeParse([{ group: "nao_lavavel_contaminada", material: "pead", kg: 1 }]).success).toBe(false);
  });

  it("volume fora do Talão é recusado", () => {
    expect(receivedLinesSchema.safeParse([{ ...pead1L, volume: "2" }]).success).toBe(false);
  });

  it("kg em todos os grupos: laváveis também podem ir em kg (coluna Kg do Talão)", () => {
    const parsed = receivedLinesSchema.safeParse([
      pead1L,
      { group: "lavavel_nao_contaminada", material: "pead", kg: 12 },
      { group: "lavavel_contaminada", material: "metal", kg: 3.5 },
      coexContaminada,
    ]);
    expect(parsed.success).toBe(true);
    expect(parsed.data?.[1]).toEqual({ group: "lavavel_nao_contaminada", material: "pead", kg: 12 });
  });

  it("unidades e kg do mesmo material convivem; kg repetido do mesmo material não", () => {
    const peadKg: ReceivedLine = { group: "lavavel_nao_contaminada", material: "pead", kg: 12 };
    expect(receivedLinesSchema.safeParse([pead1L, peadKg]).success).toBe(true);
    expect(receivedLinesSchema.safeParse([peadKg, { ...peadKg, kg: 1 }]).error?.issues[0]?.message).toBe(RECEIVING_MESSAGES.duplicate);
    expect(lineKey(peadKg)).toBe("lavavel_nao_contaminada|pead|kg");
    expect(lineKey(coexContaminada)).toBe("lavavel_contaminada|coex|un");
  });

  it("laváveis em kg seguem a regra do peso (até 2 casas)", () => {
    expect(receivedLinesSchema.safeParse([{ group: "lavavel_contaminada", material: "pead", kg: 1.234 }]).success).toBe(false);
  });

  it("laváveis contaminadas ainda sem volume (ponto em aberto)", () => {
    const parsed = receivedLinesSchema.safeParse([{ ...coexContaminada, volume: "1" }]);
    expect(parsed.success).toBe(true);
    expect(parsed.data?.[0]).not.toHaveProperty("volume");
  });

  it.each([0, -1, 1.5, 100_000])("quantidade %s é recusada", (quantity) => {
    expect(receivedLinesSchema.safeParse([{ ...pead1L, quantity }]).success).toBe(false);
  });

  it.each([0, -2, 1.234, 100_000])("peso %s é recusado", (kg) => {
    expect(receivedLinesSchema.safeParse([{ ...flexivel, kg }]).success).toBe(false);
  });

  it("peso com 2 casas é aceito", () => {
    expect(receivedLinesSchema.safeParse([{ ...flexivel, kg: 2.25 }]).success).toBe(true);
    expect(receivedLinesSchema.safeParse([{ ...flexivel, kg: 0.1 }]).success).toBe(true);
  });
});

describe("entrada digitada", () => {
  it.each([
    ["2", 2],
    ["02", 2],
    ["2,5", 2.5],
    ["2.5", 2.5],
    ["0,25", 0.25],
    [" 10 ", 10],
  ])("kg %j → %s", (text, value) => {
    expect(parseKgInput(text)).toBe(value);
  });

  it.each(["", "0", "0,00", "2,555", "abc", "-1", "1,2,3", "100000"])("kg %j é inválido", (text) => {
    expect(parseKgInput(text)).toBeNaN();
  });

  it("unidades", () => {
    expect(parseUnitsInput("63")).toBe(63);
    expect(parseUnitsInput("063")).toBe(63);
    expect(parseUnitsInput("0")).toBeNaN();
    expect(parseUnitsInput("1,5")).toBeNaN();
    expect(parseUnitsInput("")).toBeNaN();
  });
});

describe("totais e textos", () => {
  it("totais por grupo: unidades e kg separados, somados sem erro de arredondamento", () => {
    const totals = groupTotals([
      pead1L,
      { ...pead1L, volume: "5", quantity: 7 },
      { group: "lavavel_nao_contaminada", material: "coex", kg: 0.1 },
      { group: "lavavel_nao_contaminada", material: "metal", kg: 0.2 },
      coexContaminada,
      { ...flexivel, kg: 0.1 },
      { group: "nao_lavavel_contaminada", material: "papelao", kg: 0.2 },
    ]);
    expect(totals).toEqual({
      lavavel_nao_contaminada: { units: 70, kg: 0.3 },
      lavavel_contaminada: { units: 4, kg: 0 },
      nao_lavavel_contaminada: { units: 0, kg: 0.3 },
    });
    expect(describeTotals("lavavel_nao_contaminada", totals)).toBe("70 un + 0,3 kg");
    expect(describeTotals("lavavel_contaminada", totals)).toBe("4 un");
    expect(describeTotals("nao_lavavel_contaminada", totals)).toBe("0,3 kg");
    expect(describeTotals("lavavel_contaminada", groupTotals([{ group: "lavavel_contaminada", material: "pead", kg: 2 }]))).toBe("2 kg");
  });

  it("rótulos", () => {
    expect(volumeLabel("0.3")).toBe("0,3 L");
    expect(formatKg(2.5)).toBe("2,5");
    expect(formatKg(2)).toBe("2");
    expect(describeLine(pead1L)).toBe("PEAD 1 L — 63 un");
    expect(describeLine(flexivel)).toBe("Plástico flexível — 2 kg");
    expect(describeLine(coexContaminada)).toBe("COEX — 4 un");
    expect(describeLine({ group: "lavavel_nao_contaminada", material: "pead", kg: 12 })).toBe("PEAD — 12 kg");
  });

  it("ordem do Talão e chave de combinação", () => {
    expect(sortLines([flexivel, coexContaminada, { ...pead1L, volume: "5" }, pead1L])).toEqual([
      pead1L,
      { ...pead1L, volume: "5" },
      coexContaminada,
      flexivel,
    ]);
    expect(lineKey(pead1L)).toBe("lavavel_nao_contaminada|pead|1");
    expect(lineKey(flexivel)).toBe("nao_lavavel_contaminada|plastico_flexivel|kg");
    // kg depois dos volumes, como a coluna Kg do Talão.
    const peadKg: ReceivedLine = { group: "lavavel_nao_contaminada", material: "pead", kg: 12 };
    expect(sortLines([peadKg, pead1L])).toEqual([pead1L, peadKg]);
  });

  it("aviso das laváveis contaminadas", () => {
    expect(hasContaminatedWashables([pead1L])).toBe(false);
    expect(hasContaminatedWashables([pead1L, coexContaminada])).toBe(true);
  });

  it("número do Comprovante", () => {
    expect(formatReceiptNumber(2026, 1)).toBe("ARISBA-2026-000001");
    expect(formatReceiptNumber(2026, 1542)).toBe("ARISBA-2026-001542");
    expect(formatReceiptNumber(2027, 1_234_567)).toBe("ARISBA-2027-1234567");
  });
});

describe("dados que vêm do banco e nomes do Talão", () => {
  it("parseReceivedLines guarda só as linhas válidas", () => {
    expect(parseReceivedLines([pead1L, { group: "outro", material: "x" }, flexivel, "lixo"])).toEqual([pead1L, flexivel]);
    expect(parseReceivedLines(null)).toEqual([]);
    expect(parseReceivedLines({})).toEqual([]);
  });

  it("Devolvido por: Portador quando informado, senão o Produtor", () => {
    expect(deliveredByName("  Portador Teste ", "Produtor Teste")).toBe("Portador Teste");
    expect(deliveredByName("", "Produtor Teste")).toBe("Produtor Teste");
    expect(deliveredByName(null, null)).toBe("Produtor");
  });
});
