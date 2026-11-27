import qrcode from "qrcode-generator";

/**
 * QR do Comprovante, gerado no aparelho (sem internet).
 *
 * Dependência `qrcode-generator` (MIT, sem dependências, versão travada):
 * escolhida em 27/11/2026 em vez de código próprio porque a correção de erro
 * (Reed-Solomon) e a escolha de máscara do QR são delicadas e um erro ali
 * gera QR que alguns leitores não leem (CLAUDE.md §6.4).
 */

/** Margem obrigatória ("quiet zone") em módulos. */
const QUIET_ZONE = 4;

/** Matriz do QR (true = módulo escuro). Correção de erro M: aguenta borrão/dobra no papel. */
export function qrMatrix(text: string): boolean[][] {
  const qr = qrcode(0, "M");
  qr.addData(text, "Byte");
  qr.make();
  const size = qr.getModuleCount();
  return Array.from({ length: size }, (_, row) => Array.from({ length: size }, (_, col) => qr.isDark(row, col)));
}

/** Traço SVG (um quadradinho por módulo escuro) com margem, para `<svg viewBox="0 0 size size">`. */
export function qrSvgPath(text: string): { size: number; path: string } {
  const matrix = qrMatrix(text);
  const parts: string[] = [];
  matrix.forEach((row, r) =>
    row.forEach((dark, c) => {
      if (dark) parts.push(`M${c + QUIET_ZONE} ${r + QUIET_ZONE}h1v1h-1z`);
    }),
  );
  return { size: matrix.length + QUIET_ZONE * 2, path: parts.join("") };
}
