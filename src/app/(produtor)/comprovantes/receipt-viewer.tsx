"use client";

import { useEffect, useRef, useState } from "react";
import { formatIsoDateBR } from "@/lib/nfe/deadline-view";
import type { LocalReceipt } from "@/lib/offline/db";
import { receiptDownloadName } from "@/lib/receipts/receipts-view";

interface ReceiptViewerProps {
  receipt: LocalReceipt;
  /** Object URL criado por quem abriu; revogado por quem fecha. */
  url: string;
  mimeType: string;
  fromDevice: boolean;
  onClose: () => void;
}

const actionClass =
  "flex min-h-12 w-full items-center justify-center rounded-lg px-4 text-lg font-semibold focus:outline-none focus:ring-4";

/** Visualizador em tela cheia (funciona offline: o arquivo vem do aparelho). */
export function ReceiptViewer({ receipt, url, mimeType, fromDevice, onClose }: ReceiptViewerProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [zoomed, setZoomed] = useState(false);
  const isPdf = mimeType === "application/pdf";

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={`Comprovante de ${formatIsoDateBR(receipt.delivered_at)}`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-white p-0 text-neutral-950 backdrop:bg-black/70"
    >
      <div className="flex h-full flex-col pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">
        <header className="flex items-center justify-between gap-3 border-b-2 border-neutral-200 px-4 py-3">
          <div className="flex flex-col">
            <h2 className="text-lg font-bold">Comprovante de devolução</h2>
            <p className="text-sm text-neutral-800">
              Entrega em {formatIsoDateBR(receipt.delivered_at)}
              {fromDevice ? " · salvo no aparelho" : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-12 rounded-lg border-2 border-neutral-800 px-4 text-base font-semibold focus:outline-none focus:ring-4 focus:ring-neutral-800/30"
          >
            Fechar
          </button>
        </header>

        <div className="flex-1 overflow-auto bg-neutral-100">
          {isPdf ? (
            <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
              <svg viewBox="0 0 24 24" aria-hidden="true" className="h-20 w-20 text-red-800">
                <path d="M6 3h9l4 4v14H6zM14 3v5h5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
                <text x="12" y="17" textAnchor="middle" fontSize="5" fontWeight="700" fill="currentColor">
                  PDF
                </text>
              </svg>
              <p className="text-lg">Toque em “Abrir PDF” para mostrar o documento ao fiscal.</p>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setZoomed((value) => !value)}
              aria-label={zoomed ? "Reduzir imagem" : "Ampliar imagem"}
              className={`block ${zoomed ? "min-h-full min-w-full cursor-zoom-out" : "h-full w-full cursor-zoom-in"}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- object URL local (offline), fora do otimizador */}
              <img
                src={url}
                alt={`Comprovante de devolução de ${formatIsoDateBR(receipt.delivered_at)}`}
                className={zoomed ? "max-w-none" : "h-full w-full object-contain"}
              />
            </button>
          )}
        </div>

        <footer className="flex flex-col gap-2 border-t-2 border-neutral-200 p-4">
          {isPdf && (
            <a href={url} target="_blank" rel="noopener" className={`${actionClass} bg-green-800 text-white focus:ring-green-800/40`}>
              Abrir PDF
            </a>
          )}
          {!isPdf && <p className="text-center text-sm text-neutral-800">Toque na imagem para ampliar.</p>}
          <a
            href={url}
            download={receiptDownloadName(receipt.delivered_at, mimeType)}
            className={`${actionClass} border-2 border-green-800 text-green-950 focus:ring-green-800/30`}
          >
            Baixar arquivo
          </a>
        </footer>
      </div>
    </dialog>
  );
}
