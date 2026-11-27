import { describe, expect, it } from "vitest";
import { qrMatrix, qrSvgPath } from "./qr";

const URL = "https://arisba-app-arisbna.vercel.app/verificar/ABCDE-FGHJK-MNPQR-STVWX-YZ0123";

describe("QR do Comprovante (gerado no aparelho, sem internet)", () => {
  it("matriz quadrada com os três padrões de localização nos cantos", () => {
    const matrix = qrMatrix(URL);
    const size = matrix.length;
    expect(size).toBeGreaterThanOrEqual(21);
    expect((size - 17) % 4).toBe(0); // tamanhos válidos de QR: 21, 25, 29…
    expect(matrix.every((row) => row.length === size)).toBe(true);

    // Padrão de localização 7×7: borda escura, anel claro, miolo 3×3 escuro.
    const finder = (top: number, left: number) => {
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 7; c++) {
          const border = r === 0 || r === 6 || c === 0 || c === 6;
          const core = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          expect(matrix[top + r]?.[left + c], `(${top + r},${left + c})`).toBe(border || core);
        }
      }
    };
    finder(0, 0);
    finder(0, size - 7);
    finder(size - 7, 0);
  });

  it("mesmo endereço → mesmo QR; endereço diferente → QR diferente", () => {
    expect(qrSvgPath(URL)).toEqual(qrSvgPath(URL));
    expect(qrSvgPath(URL).path).not.toBe(qrSvgPath(`${URL}X`).path);
  });

  it("traço SVG com margem de 4 módulos e um quadradinho por módulo escuro", () => {
    const { size, path } = qrSvgPath(URL);
    const dark = qrMatrix(URL).flat().filter(Boolean).length;
    expect(size).toBe(qrMatrix(URL).length + 8);
    expect(path.match(/M/g)).toHaveLength(dark);
    expect(path.startsWith("M4 4h1v1h-1z")).toBe(true); // canto do padrão de localização, depois da margem
  });
});

describe("o QR gerado é lido por um leitor de verdade (ZXing, já usado no scanner de NF-e)", () => {
  it("decodifica de volta para o endereço de verificação", async () => {
    const { BinaryBitmap, HybridBinarizer, QRCodeReader, RGBLuminanceSource } = await import("@zxing/library");
    const matrix = qrMatrix(URL);
    const scale = 6;
    const margin = 4;
    const side = (matrix.length + margin * 2) * scale;
    const pixels = new Uint8ClampedArray(side * side).fill(255);
    matrix.forEach((row, r) =>
      row.forEach((dark, c) => {
        if (!dark) return;
        for (let y = 0; y < scale; y++) {
          for (let x = 0; x < scale; x++) pixels[((r + margin) * scale + y) * side + (c + margin) * scale + x] = 0;
        }
      }),
    );
    const bitmap = new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(pixels, side, side)));
    expect(new QRCodeReader().decode(bitmap).getText()).toBe(URL);
  });
});
