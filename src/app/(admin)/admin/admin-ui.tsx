"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import type { AppointmentStatus } from "@/lib/admin/admin-types";
import { ADMIN_STATUS_LABEL } from "@/lib/admin/admin-view";

/** Peças visuais do painel: alto contraste, alvos de toque ≥ 48px (min-h-12). */

export const primaryButton =
  "min-h-12 rounded-full bg-green-800 px-4 text-base font-semibold text-white hover:bg-green-900 " +
  "focus:outline-none focus:ring-4 focus:ring-green-800/40 disabled:cursor-not-allowed disabled:opacity-50";

export const secondaryButton =
  "min-h-12 rounded-full border-2 border-neutral-800 bg-white px-4 text-base font-semibold text-neutral-950 " +
  "hover:bg-neutral-100 focus:outline-none focus:ring-4 focus:ring-neutral-800/30 disabled:cursor-not-allowed disabled:opacity-50";

export const dangerButton =
  "min-h-12 rounded-full border-2 border-red-700 bg-white px-4 text-base font-semibold text-red-800 " +
  "hover:bg-red-50 focus:outline-none focus:ring-4 focus:ring-red-700/30 disabled:cursor-not-allowed disabled:opacity-50";

export const inputClass =
  "min-h-12 w-full rounded-lg border-2 border-neutral-700 bg-white px-3 text-base text-neutral-950 " +
  "focus:border-green-800 focus:outline-none focus:ring-2 focus:ring-green-800/40 aria-[invalid=true]:border-red-700";

export const labelClass = "flex flex-col gap-1 text-base font-semibold text-neutral-950";

export function FieldError({ id, message }: { id: string; message: string | undefined }) {
  if (!message) return null;
  return (
    <span id={id} className="text-sm font-semibold text-red-800">
      {message}
    </span>
  );
}

export function Notice({ tone, children }: { tone: "error" | "info" | "success"; children: ReactNode }) {
  const styles = {
    error: "border-red-700 bg-red-50",
    info: "border-amber-600 bg-amber-50",
    success: "border-green-800 bg-green-50",
  }[tone];
  return (
    <p role={tone === "error" ? "alert" : "status"} className={`rounded-lg border-l-4 p-3 text-base text-neutral-950 ${styles}`}>
      {children}
    </p>
  );
}

const STATUS_BADGE: Record<AppointmentStatus, string> = {
  scheduled: "bg-amber-100 text-amber-950 border-amber-700",
  checked_in: "bg-green-100 text-green-950 border-green-800",
  cancelled: "bg-neutral-200 text-neutral-900 border-neutral-600",
};

export function StatusBadge({ status }: { status: AppointmentStatus }) {
  return (
    <span className={`inline-flex items-center rounded-full border px-3 py-1 text-sm font-bold ${STATUS_BADGE[status]}`}>
      {ADMIN_STATUS_LABEL[status]}
    </span>
  );
}

export function ActiveBadge({ active }: { active: boolean }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-3 py-1 text-sm font-bold ${
        active ? "border-green-800 bg-green-100 text-green-950" : "border-neutral-600 bg-neutral-200 text-neutral-900"
      }`}
    >
      {active ? "Ativo" : "Desativado"}
    </span>
  );
}

/**
 * Janela modal nativa (`<dialog>`): foco preso, Esc fecha. Conteúdo rola em
 * telas pequenas (celular no check-in em campo).
 */
export function AdminDialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    // Quem abriu a janela (ex.: botão "Editar") recebe o foco de volta ao fechar:
    // o <dialog> já saiu da página quando este cleanup roda, então o navegador não faz isso sozinho.
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
      if (opener?.isConnected) opener.focus();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        // O React propaga "cancel" pela árvore de componentes: o Esc de uma confirmação
        // aberta dentro desta janela não pode fechar esta janela (e perder o que foi digitado).
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
      // max-w-none: o navegador limita todo <dialog> modal a "100% − 38px" e, no celular,
      // isso apertava o Check-in (e o quadro de assinatura) além da largura pedida aqui.
      className="m-auto max-h-[94dvh] w-[min(calc(100%-0.75rem),36rem)] max-w-none overflow-y-auto rounded-2xl bg-white p-0 text-neutral-950 shadow-2xl backdrop:bg-black/60 sm:max-h-[92dvh] sm:w-[min(calc(100%-1.5rem),36rem)]"
    >
      <div className="flex flex-col gap-4 p-3 sm:p-5">
        <h2 id={titleId} className="text-xl font-bold leading-snug">
          {title}
        </h2>
        {children}
      </div>
    </dialog>
  );
}
