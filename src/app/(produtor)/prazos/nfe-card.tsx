"use client";

import type { ReactNode } from "react";
import { todayInBahia } from "@/domain/deadlines";
import type { UrgencyStatus } from "@/domain/types";
import type { LocalNfeRecord } from "@/lib/offline/db";
import {
  URGENCY_LABEL,
  daysRemainingLabel,
  describeDeadline,
  formatIsoDateBR,
  maskChNFe,
} from "@/lib/nfe/deadline-view";

const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

/** Cor + texto + ícone: legível sob sol e para daltônicos. */
const URGENCY_STYLE: Record<UrgencyStatus, { badge: string; border: string; icon: ReactNode }> = {
  verde: {
    badge: "bg-green-800 text-white",
    border: "border-l-green-800",
    icon: <path d="M20 6L9 17l-5-5" {...stroke} />,
  },
  amarelo: {
    badge: "bg-amber-300 text-neutral-950",
    border: "border-l-amber-500",
    icon: <path d="M12 3l10 18H2zM12 10v5M12 18v.5" {...stroke} />,
  },
  vermelho: {
    badge: "bg-red-700 text-white",
    border: "border-l-red-700",
    icon: <path d="M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" {...stroke} />,
  },
  vencido: {
    badge: "bg-neutral-950 text-white",
    border: "border-l-neutral-950",
    icon: <path d="M8 3h8l5 5v8l-5 5H8l-5-5V8zM9 9l6 6M15 9l-6 6" {...stroke} />,
  },
};

interface NfeCardProps {
  record: LocalNfeRecord;
  today: string;
  onMarkReturned: (record: LocalNfeRecord) => void;
  onDelete: (record: LocalNfeRecord) => void;
}

export function NfeCard({ record, today, onMarkReturned, onDelete }: NfeCardProps) {
  const isReturned = record.status === "returned";
  const { daysRemaining, urgency } = describeDeadline(record.due_date, today);
  const style = URGENCY_STYLE[urgency];
  const title = record.label ?? (record.ch_nfe ? `NF-e ${maskChNFe(record.ch_nfe)}` : "Nota sem apelido");

  return (
    <article
      className={`flex flex-col gap-3 rounded-xl border-2 border-l-8 border-neutral-300 bg-white p-4 ${
        isReturned ? "border-l-neutral-400" : style.border
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-lg font-bold leading-snug text-neutral-950">{title}</h3>
        {isReturned ? (
          <span className="rounded-full border-2 border-green-800 px-3 py-1 text-sm font-bold text-green-900">
            Devolvida
          </span>
        ) : (
          <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold ${style.badge}`}>
            <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4">
              {style.icon}
            </svg>
            {URGENCY_LABEL[urgency]}
          </span>
        )}
      </div>

      {!isReturned && <p className="text-2xl font-extrabold text-neutral-950">{daysRemainingLabel(daysRemaining)}</p>}

      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-base text-neutral-900">
        <dt className="font-semibold">Emissão</dt>
        <dd>{formatIsoDateBR(record.emission_date)}</dd>
        <dt className="font-semibold">Prazo final</dt>
        <dd>{formatIsoDateBR(record.due_date)}</dd>
        {isReturned && record.returned_at && (
          <>
            <dt className="font-semibold">Devolvida em</dt>
            {/* returned_at é timestamp UTC: converte para a data civil da Bahia. */}
            <dd>{formatIsoDateBR(todayInBahia(new Date(record.returned_at)))}</dd>
          </>
        )}
        {record.label && record.ch_nfe && (
          <>
            <dt className="font-semibold">Chave</dt>
            <dd className="font-mono">{maskChNFe(record.ch_nfe)}</dd>
          </>
        )}
      </dl>

      {record.syncStatus === "pending" && (
        <p className="inline-flex w-fit items-center gap-1.5 rounded-md bg-neutral-200 px-2 py-1 text-sm font-semibold text-neutral-900">
          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4">
            <path d="M3 3l18 18M7 18h10a4 4 0 0 0 1.5-7.7A6 6 0 0 0 8.4 7M5.2 9.4A4.5 4.5 0 0 0 7 18" {...stroke} />
          </svg>
          Aguardando internet
        </p>
      )}
      {record.syncStatus === "error" && (
        <p role="alert" className="rounded-md border-2 border-red-700 bg-red-50 px-3 py-2 text-sm font-semibold text-red-900">
          {record.syncError ?? "Não foi possível sincronizar esta nota."}
        </p>
      )}

      <div className="grid grid-cols-2 gap-2">
        {!isReturned && (
          <button
            type="button"
            onClick={() => onMarkReturned(record)}
            className="min-h-12 rounded-full bg-green-800 px-3 text-base font-semibold text-white hover:bg-green-900 focus:outline-none focus:ring-4 focus:ring-green-800/40"
          >
            Marcar como devolvida
          </button>
        )}
        <button
          type="button"
          onClick={() => onDelete(record)}
          className={`min-h-12 rounded-lg border-2 border-red-800 px-3 text-base font-semibold text-red-900 hover:bg-red-50 focus:outline-none focus:ring-4 focus:ring-red-800/30 ${
            isReturned ? "col-span-2" : ""
          }`}
        >
          Excluir
        </button>
      </div>
    </article>
  );
}
