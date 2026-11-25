"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel?: string;
  /** `danger` para ações destrutivas (excluir, cancelar): botão vermelho e foco inicial em "voltar". */
  tone?: "default" | "danger";
}

interface PendingConfirm extends ConfirmOptions {
  resolve: (confirmed: boolean) => void;
}

/**
 * Confirmação dentro do app (substitui `window.confirm`, que mostra
 * "localhost diz…" e foge do visual). Uso:
 *
 *   const { confirm, dialog } = useConfirmDialog();
 *   if (await confirm({ title: "Excluir?", confirmLabel: "Excluir", tone: "danger" })) …
 *   return <>{…}{dialog}</>;
 */
export function useConfirmDialog(): { confirm: (options: ConfirmOptions) => Promise<boolean>; dialog: ReactNode } {
  const [pending, setPending] = useState<PendingConfirm | null>(null);

  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        setPending({ ...options, resolve });
      }),
    [],
  );

  const close = useCallback(
    (confirmed: boolean) => {
      pending?.resolve(confirmed);
      setPending(null);
    },
    [pending],
  );

  const dialog = pending ? <ConfirmDialog options={pending} onClose={close} /> : null;
  return { confirm, dialog };
}

function ConfirmDialog({ options, onClose }: { options: ConfirmOptions; onClose: (confirmed: boolean) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const messageId = useId();
  const danger = options.tone === "danger";

  useEffect(() => {
    const dialog = ref.current;
    // <dialog> nativo em modo modal: foco preso, fundo inerte, Esc dispara "cancel".
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={options.message ? messageId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        onClose(false);
      }}
      onClick={(event) => {
        // Toque fora do cartão (no fundo escurecido) = voltar.
        if (event.target === ref.current) onClose(false);
      }}
      className="m-auto w-[min(calc(100%-2rem),26rem)] rounded-2xl bg-white p-0 text-neutral-950 shadow-2xl backdrop:bg-black/60"
    >
      <div className="flex flex-col gap-4 p-5">
        <h2 id={titleId} className="text-xl font-bold leading-snug">
          {options.title}
        </h2>
        {options.message && (
          <p id={messageId} className="text-base text-neutral-900">
            {options.message}
          </p>
        )}
        <div className="flex flex-col gap-2 pt-1">
          <button
            type="button"
            autoFocus={!danger}
            onClick={() => onClose(true)}
            className={`min-h-12 w-full rounded-lg px-4 text-lg font-semibold text-white focus:outline-none focus:ring-4 ${
              danger
                ? "bg-red-700 hover:bg-red-800 focus:ring-red-700/40"
                : "bg-green-800 hover:bg-green-900 focus:ring-green-800/40"
            }`}
          >
            {options.confirmLabel}
          </button>
          <button
            type="button"
            autoFocus={danger}
            onClick={() => onClose(false)}
            className="min-h-12 w-full rounded-lg border-2 border-neutral-800 px-4 text-lg font-semibold text-neutral-950 hover:bg-neutral-100 focus:outline-none focus:ring-4 focus:ring-neutral-800/30"
          >
            {options.cancelLabel ?? "Voltar"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
