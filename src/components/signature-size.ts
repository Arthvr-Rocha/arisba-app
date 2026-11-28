/**
 * Ajusta o tamanho real (pixels) do canvas à caixa que ele ocupa na tela.
 *
 * Por que existe: o quadro de assinatura monta antes de o `<dialog>` do
 * Check-in abrir; medido ali, o canvas ficava 0×0 e o traço era gravado sem
 * aparecer. Agora o tamanho é conferido sempre que a caixa muda e antes de
 * cada traço. Só redimensiona quando muda de verdade (redimensionar apaga o
 * desenho) e nunca zera um canvas por causa de uma caixa ainda invisível.
 *
 * @returns `true` se mudou o tamanho (aí é preciso redesenhar).
 */
export function syncCanvasSize(
  canvas: { width: number; height: number },
  box: { width: number; height: number },
  ratio: number,
): boolean {
  if (box.width <= 0 || box.height <= 0) return false;
  const width = Math.round(box.width * ratio);
  const height = Math.round(box.height * ratio);
  if (canvas.width === width && canvas.height === height) return false;
  canvas.width = width;
  canvas.height = height;
  return true;
}
