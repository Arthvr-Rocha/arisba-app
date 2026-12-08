"use client";

import { useEffect, useId, useRef, useState, type PointerEvent } from "react";
import { SIGNATURE_VIEWBOX, strokesToSignaturePath, type SignaturePoint } from "@/domain/signature";
import { syncCanvasSize } from "./signature-size";

/** Desenha uma assinatura gravada (traço SVG do quadro 600×200). */
export function SignatureImage({ path, label, className = "" }: { path: string; label: string; className?: string }) {
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${SIGNATURE_VIEWBOX.width} ${SIGNATURE_VIEWBOX.height}`}
      preserveAspectRatio="xMidYMid meet"
      className={`h-auto w-full ${className}`}
    >
      <path d={path} fill="none" stroke="#111827" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Pinta os traços no canvas (em px do elemento, ajustado à densidade da tela). */
function paint(canvas: HTMLCanvasElement | null, strokes: readonly SignaturePoint[][]) {
  const ctx = canvas?.getContext("2d");
  if (!canvas || !ctx) return;
  const ratio = window.devicePixelRatio || 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.lineWidth = 2.5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#111827";
  for (const stroke of strokes) {
    ctx.beginPath();
    stroke.forEach((point, index) => (index === 0 ? ctx.moveTo(point.x, point.y) : ctx.lineTo(point.x, point.y)));
    if (stroke.length === 1 && stroke[0]) ctx.lineTo(stroke[0].x + 0.1, stroke[0].y + 0.1);
    ctx.stroke();
  }
}

interface SignaturePadProps {
  /** Título acima do quadro, ex.: "Devolvido por — Fulano". */
  label: string;
  /** Recebe o traço SVG a cada mudança ("" quando limpo). */
  onChange: (path: string) => void;
  error?: string;
}

/**
 * Quadro para assinar com o dedo (tablet, celular) ou mouse, sem biblioteca:
 * canvas + Pointer Events. Entrega o traço no quadro fixo 600×200.
 */
export function SignaturePad({ label, onChange, error }: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokesRef = useRef<SignaturePoint[][]>([]);
  const drawingRef = useRef(false);
  const [empty, setEmpty] = useState(true);
  const id = useId();

  // Mantém o canvas no tamanho real da tela (nítido em alta densidade). O quadro
  // monta antes de o <dialog> abrir (0×0): o ResizeObserver avisa quando ele
  // aparece, e cada traço confere o tamanho de novo (ver syncCanvasSize).
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const resize = () => {
      if (syncCanvasSize(canvas, canvas.getBoundingClientRect(), window.devicePixelRatio || 1)) {
        paint(canvas, strokesRef.current);
      }
    };
    resize();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(resize);
    observer?.observe(canvas);
    window.addEventListener("resize", resize);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", resize);
    };
  }, []);

  function redraw() {
    const canvas = canvasRef.current;
    if (canvas) syncCanvasSize(canvas, canvas.getBoundingClientRect(), window.devicePixelRatio || 1);
    paint(canvas, strokesRef.current);
  }

  function point(event: PointerEvent<HTMLCanvasElement>): SignaturePoint {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function emit() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    onChange(strokesToSignaturePath(strokesRef.current, { width: rect.width, height: rect.height }));
  }

  function start(event: PointerEvent<HTMLCanvasElement>) {
    event.preventDefault();
    try {
      // Mantém o traço no quadro mesmo se o dedo sair dele; em alguns navegadores
      // de toque isso falha se o toque já terminou: o traço segue mesmo assim.
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* sem captura: o traço termina ao sair do quadro */
    }
    drawingRef.current = true;
    strokesRef.current.push([point(event)]);
    setEmpty(false);
    redraw();
  }

  function move(event: PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    event.preventDefault();
    strokesRef.current[strokesRef.current.length - 1]?.push(point(event));
    redraw();
  }

  function end() {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    emit();
  }

  function clear() {
    strokesRef.current = [];
    setEmpty(true);
    redraw();
    onChange("");
  }

  return (
    <div className="flex flex-col gap-1">
      <span id={`${id}-titulo`} className="text-base font-semibold text-neutral-950">
        {label}
      </span>
      <div className={`relative rounded-lg border-2 bg-white ${error ? "border-red-700" : "border-neutral-700"}`}>
        <canvas
          ref={canvasRef}
          role="img"
          aria-labelledby={`${id}-titulo`}
          aria-describedby={error ? `${id}-erro` : undefined}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          onPointerLeave={end}
          className="block aspect-[2/1] w-full cursor-crosshair touch-none select-none rounded-lg sm:aspect-[3/1]"
        />
        {empty && (
          <span className="pointer-events-none absolute inset-x-0 bottom-3 text-center text-sm text-neutral-500">
            Assine aqui com o dedo
          </span>
        )}
        <span aria-hidden="true" className="pointer-events-none absolute inset-x-6 bottom-8 border-b border-dashed border-neutral-400" />
      </div>
      <div className="flex items-center justify-between gap-2">
        {error ? (
          <p id={`${id}-erro`} role="alert" className="text-sm font-semibold text-red-800">
            {error}
          </p>
        ) : (
          <span />
        )}
        <button
          type="button"
          onClick={clear}
          className="min-h-12 shrink-0 rounded-lg border-2 border-neutral-800 px-4 text-base font-semibold text-neutral-950 hover:bg-neutral-100 focus:outline-none focus:ring-4 focus:ring-neutral-800/30"
        >
          Limpar
        </button>
      </div>
    </div>
  );
}
