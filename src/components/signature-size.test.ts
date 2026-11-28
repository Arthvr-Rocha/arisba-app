import { describe, expect, it } from "vitest";
import { syncCanvasSize } from "./signature-size";

describe("syncCanvasSize (quadro de assinatura)", () => {
  it("canvas medido com o diálogo ainda fechado (0×0) ganha o tamanho real quando aparece", () => {
    // Bug: o quadro mediu 0×0 antes do showModal; o traço era gravado mas não aparecia.
    const canvas = { width: 0, height: 0 };
    expect(syncCanvasSize(canvas, { width: 300, height: 100 }, 2)).toBe(true);
    expect(canvas).toEqual({ width: 600, height: 200 });
  });

  it("mesmo tamanho: não mexe (redimensionar apagaria o desenho)", () => {
    const canvas = { width: 600, height: 200 };
    expect(syncCanvasSize(canvas, { width: 300, height: 100 }, 2)).toBe(false);
    expect(canvas).toEqual({ width: 600, height: 200 });
  });

  it("caixa ainda invisível (0×0): não zera um canvas que já tinha tamanho", () => {
    const canvas = { width: 600, height: 200 };
    expect(syncCanvasSize(canvas, { width: 0, height: 0 }, 2)).toBe(false);
    expect(canvas).toEqual({ width: 600, height: 200 });
  });

  it("arredonda para pixels inteiros em telas de densidade fracionária", () => {
    const canvas = { width: 0, height: 0 };
    syncCanvasSize(canvas, { width: 333.4, height: 111.1 }, 1.5);
    expect(canvas).toEqual({ width: 500, height: 167 });
  });
});
