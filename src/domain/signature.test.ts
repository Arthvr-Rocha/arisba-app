import { describe, expect, it } from "vitest";
import {
  SIGNATURE_MAX_LENGTH,
  SIGNATURE_VIEWBOX,
  signatureProblem,
  strokesToSignaturePath,
} from "./signature";

describe("strokesToSignaturePath", () => {
  it("converte os traços do quadro para o viewBox fixo (600×200), em inteiros", () => {
    // Quadro de 300×100 px: tudo dobra para caber em 600×200.
    const path = strokesToSignaturePath(
      [
        [
          { x: 10, y: 10 },
          { x: 50.4, y: 20.6 },
          { x: 100, y: 50 },
        ],
        [
          { x: 150, y: 80 },
          { x: 200, y: 90 },
        ],
      ],
      { width: 300, height: 100 },
    );
    expect(path).toBe("M20 20 L101 41 L200 100 M300 160 L400 180");
    expect(SIGNATURE_VIEWBOX).toEqual({ width: 600, height: 200 });
  });

  it("descarta pontos repetidos seguidos e prende o traço dentro do quadro", () => {
    const path = strokesToSignaturePath(
      [
        [
          { x: -5, y: 10 },
          { x: -5, y: 10 },
          { x: 700, y: 250 },
        ],
      ],
      { width: 600, height: 200 },
    );
    expect(path).toBe("M0 10 L600 200");
  });

  it("toque sem arrastar vira um ponto visível; traço vazio some", () => {
    expect(strokesToSignaturePath([[{ x: 30, y: 40 }], []], { width: 600, height: 200 })).toBe("M30 40 L30 40");
    expect(strokesToSignaturePath([], { width: 600, height: 200 })).toBe("");
  });

  it("quadro mais alto (celular, 2:1): mantém a proporção e centraliza, sem achatar", () => {
    // Quadro de 300×150 px. Escala única = min(600/300, 200/150) = 4/3;
    // o desenho ocupa 400 de largura, centralizado (margem de 100 de cada lado).
    const path = strokesToSignaturePath(
      [
        [
          { x: 0, y: 0 },
          { x: 150, y: 75 },
          { x: 300, y: 150 },
        ],
      ],
      { width: 300, height: 150 },
    );
    expect(path).toBe("M100 0 L300 100 L500 200");
  });

  it("um círculo desenhado num quadro 2:1 continua redondo no Comprovante", () => {
    // Quadrado de 60×60 px num quadro de 320×160: largura e altura gravadas iguais.
    const path = strokesToSignaturePath(
      [
        [
          { x: 100, y: 50 },
          { x: 160, y: 50 },
          { x: 160, y: 110 },
        ],
      ],
      { width: 320, height: 160 },
    );
    const numbers = path.match(/\d+/g)?.map(Number) ?? [];
    const xs = numbers.filter((_, index) => index % 2 === 0);
    const ys = numbers.filter((_, index) => index % 2 === 1);
    expect(Math.max(...xs) - Math.min(...xs)).toBe(Math.max(...ys) - Math.min(...ys));
  });
});

describe("signatureProblem", () => {
  const scribble = "M10 10 L80 60 L150 20 L220 90 M260 40 L330 120";

  it("assinatura de verdade passa", () => {
    expect(signatureProblem(scribble)).toBeNull();
  });

  it("vazia é recusada", () => {
    expect(signatureProblem("")).toBe("empty");
    expect(signatureProblem("   ")).toBe("empty");
  });

  it("só um toque ou risco minúsculo é recusado (não parece assinatura)", () => {
    expect(signatureProblem("M30 40 L30 40")).toBe("too_short");
    expect(signatureProblem("M30 40 L35 42")).toBe("too_short");
  });

  it("formato fora do traço SVG esperado é recusado (nada de texto ou comando estranho)", () => {
    expect(signatureProblem("M10 10 C20 20 30 30 40 40")).toBe("invalid");
    expect(signatureProblem("<script>alert(1)</script>")).toBe("invalid");
    expect(signatureProblem("M10 10 L700 20")).toBe("invalid");
    expect(signatureProblem("M10 10 L-5 20")).toBe("invalid");
  });

  it("acima do tamanho máximo é recusado", () => {
    const long = `M0 0${" L600 200 L0 0".repeat(SIGNATURE_MAX_LENGTH / 10)}`;
    expect(long.length).toBeGreaterThan(SIGNATURE_MAX_LENGTH);
    expect(signatureProblem(long)).toBe("too_long");
  });
});
