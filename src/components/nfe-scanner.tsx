"use client";

import { useEffect, useRef, useState } from "react";

interface NfeScannerProps {
  /** Texto cru lido (URL do QR Code ou 44 dígitos do código de barras). A câmera já foi liberada. */
  onDetected: (text: string) => void;
  /** Usuário fechou ou escolheu digitar manualmente. */
  onClose: () => void;
  /** Câmera indisponível (permissão, HTTPS, sem câmera, falha ao carregar): ir para o manual. */
  onUnavailable: (message: string) => void;
}

const MESSAGES = {
  insecure: "A câmera só funciona em conexão segura (HTTPS). Preencha os dados manualmente.",
  unsupported: "Este navegador não permite usar a câmera. Preencha os dados manualmente.",
  denied: "Sem permissão para usar a câmera. Libere a câmera nas configurações ou preencha manualmente.",
  noCamera: "Nenhuma câmera disponível no aparelho. Preencha os dados manualmente.",
  busy: "A câmera está sendo usada por outro app. Feche-o e tente de novo, ou preencha manualmente.",
  loadFailed: "Não foi possível abrir o leitor agora (sem internet na primeira vez?). Preencha manualmente.",
  generic: "Não foi possível abrir a câmera. Preencha os dados manualmente.",
} as const;

function cameraErrorMessage(error: unknown): string {
  const name = error instanceof DOMException || error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return MESSAGES.denied;
  if (name === "NotFoundError" || name === "OverconstrainedError") return MESSAGES.noCamera;
  if (name === "NotReadableError" || name === "AbortError") return MESSAGES.busy;
  return MESSAGES.generic;
}

/**
 * Leitor de QR Code / Code 128 da DANFE com ZXing (funciona no iOS Safari,
 * que não tem BarcodeDetector). A biblioteca só é baixada ao abrir o leitor.
 * A câmera é sempre liberada ao ler, fechar ou desmontar.
 */
export function NfeScanner({ onDetected, onClose, onUnavailable }: NfeScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const callbacksRef = useRef({ onDetected, onUnavailable });

  useEffect(() => {
    callbacksRef.current = { onDetected, onUnavailable };
  });

  useEffect(() => {
    const video = videoRef.current;
    let finished = false;
    let controls: { stop: () => void } | null = null;

    function releaseCamera() {
      controls?.stop();
      controls = null;
      const stream = video?.srcObject;
      if (stream instanceof MediaStream) for (const track of stream.getTracks()) track.stop();
      if (video) video.srcObject = null;
    }

    function fail(message: string) {
      if (finished) return;
      finished = true;
      releaseCamera();
      callbacksRef.current.onUnavailable(message);
    }

    async function start() {
      if (!video) return;
      if (!window.isSecureContext) return fail(MESSAGES.insecure);
      if (!navigator.mediaDevices?.getUserMedia) return fail(MESSAGES.unsupported);

      let zxing: [typeof import("@zxing/browser"), typeof import("@zxing/library")];
      try {
        zxing = await Promise.all([import("@zxing/browser"), import("@zxing/library")]);
      } catch {
        return fail(MESSAGES.loadFailed);
      }
      if (finished) return;

      const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = zxing;
      const hints = new Map<import("@zxing/library").DecodeHintType, unknown>([
        [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.QR_CODE, BarcodeFormat.CODE_128]],
        [DecodeHintType.TRY_HARDER, true],
      ]);
      const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 150 });

      try {
        const scannerControls = await reader.decodeFromConstraints(
          {
            audio: false,
            video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
          },
          video,
          (result) => {
            if (!result || finished) return;
            finished = true;
            releaseCamera();
            callbacksRef.current.onDetected(result.getText());
          },
        );
        controls = scannerControls;
        if (finished) {
          releaseCamera();
          return;
        }
        setReady(true);
      } catch (error) {
        fail(cameraErrorMessage(error));
      }
    }

    void start();
    return () => {
      finished = true;
      releaseCamera();
    };
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Ler QR Code ou código de barras da nota"
      className="fixed inset-0 z-[60] flex flex-col bg-black pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]"
    >
      <div className="relative flex-1 overflow-hidden">
        <video ref={videoRef} playsInline muted autoPlay className="h-full w-full object-cover" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-56 w-[85%] max-w-sm rounded-2xl border-4 border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
        </div>
        <p className="absolute inset-x-0 top-4 px-4 text-center text-lg font-bold text-white drop-shadow">
          {ready ? "Aponte para o QR Code ou o código de barras da DANFE" : "Abrindo a câmera…"}
        </p>
      </div>
      <div className="flex flex-col gap-3 bg-black p-4">
        <button
          type="button"
          onClick={onClose}
          className="min-h-12 w-full rounded-lg bg-white px-4 text-lg font-semibold text-neutral-950 focus:outline-none focus:ring-4 focus:ring-white/50"
        >
          Digitar os dados manualmente
        </button>
      </div>
    </div>
  );
}
