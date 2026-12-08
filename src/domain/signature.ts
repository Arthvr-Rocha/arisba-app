/**
 * Assinatura com o dedo (Talão: "Recebido por" e "Devolvido por").
 *
 * Guardada como traço SVG compacto num quadro fixo de 600×200: só comandos
 * `M x y` e `L x y` com inteiros dentro do quadro. Pequena (cabe na linha do
 * Comprovante e no IndexedDB), fácil de validar no servidor e desenhada igual
 * no `/admin`, na Carteira e no PDF. O banco confere o mesmo formato.
 */

export const SIGNATURE_VIEWBOX = { width: 600, height: 200 } as const;

/** Tamanho máximo do traço em caracteres (o banco usa o mesmo limite). */
export const SIGNATURE_MAX_LENGTH = 20_000;

/** Extensão mínima (em unidades do quadro) para não aceitar um toque acidental. */
const MIN_EXTENT = 20;

export interface SignaturePoint {
  x: number;
  y: number;
}

export type SignatureProblem = "empty" | "too_long" | "invalid" | "too_short";

export const SIGNATURE_MESSAGES: Record<SignatureProblem, string> = {
  empty: "Assine no quadro.",
  too_long: "Assinatura muito longa. Toque em Limpar e assine de novo.",
  invalid: "Assinatura inválida. Toque em Limpar e assine de novo.",
  too_short: "Assinatura muito pequena. Assine usando mais espaço do quadro.",
};

const PATH_PATTERN = /^M\d{1,3} \d{1,3}( L\d{1,3} \d{1,3})*( M\d{1,3} \d{1,3}( L\d{1,3} \d{1,3})*)*$/;

function clamp(value: number, max: number): number {
  return Math.min(max, Math.max(0, Math.round(value)));
}

/**
 * Traços do quadro (em px do elemento) → traço SVG no quadro fixo.
 *
 * Usa uma escala só (a que faz o quadro inteiro caber em 600×200) e centraliza:
 * no celular o quadro é mais alto que 3:1 e a assinatura não pode sair achatada.
 */
export function strokesToSignaturePath(
  strokes: readonly (readonly SignaturePoint[])[],
  size: { width: number; height: number },
): string {
  const width = size.width || 1;
  const height = size.height || 1;
  const scale = Math.min(SIGNATURE_VIEWBOX.width / width, SIGNATURE_VIEWBOX.height / height);
  const offsetX = (SIGNATURE_VIEWBOX.width - width * scale) / 2;
  const offsetY = (SIGNATURE_VIEWBOX.height - height * scale) / 2;
  const parts: string[] = [];
  for (const stroke of strokes) {
    const points: [number, number][] = [];
    for (const point of stroke) {
      const x = clamp(offsetX + point.x * scale, SIGNATURE_VIEWBOX.width);
      const y = clamp(offsetY + point.y * scale, SIGNATURE_VIEWBOX.height);
      const last = points[points.length - 1];
      if (!last || last[0] !== x || last[1] !== y) points.push([x, y]);
    }
    const first = points[0];
    if (!first) continue;
    if (points.length === 1) points.push(first);
    parts.push(points.map(([x, y], index) => `${index === 0 ? "M" : "L"}${x} ${y}`).join(" "));
  }
  return parts.join(" ");
}

/** Problema da assinatura, ou `null` se ela pode ser gravada. */
export function signatureProblem(path: string): SignatureProblem | null {
  const value = path.trim();
  if (value === "") return "empty";
  if (value.length > SIGNATURE_MAX_LENGTH) return "too_long";
  if (!PATH_PATTERN.test(value)) return "invalid";

  const numbers = value.match(/\d+/g)?.map(Number) ?? [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i + 1 < numbers.length; i += 2) {
    const x = numbers[i] ?? 0;
    const y = numbers[i + 1] ?? 0;
    if (x > SIGNATURE_VIEWBOX.width || y > SIGNATURE_VIEWBOX.height) return "invalid";
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  return Math.max(maxX - minX, maxY - minY) < MIN_EXTENT ? "too_short" : null;
}
