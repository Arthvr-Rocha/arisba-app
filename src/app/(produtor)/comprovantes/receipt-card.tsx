"use client";

import { describeReceiptRetention } from "@/domain/receipts";
import { formatIsoDateBR } from "@/lib/nfe/deadline-view";
import type { LocalAppointment, LocalReceipt } from "@/lib/offline/db";
import { appointmentLabel, fileKindLabel, formatFileSize } from "@/lib/receipts/receipts-view";

const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

interface ReceiptCardProps {
  receipt: LocalReceipt;
  today: string;
  savedOnDevice: boolean;
  appointment: LocalAppointment | null;
  fixedUnitName: string;
  busy: boolean;
  onView: () => void;
  onSave: () => void;
  onDelete: () => void;
}

export function ReceiptCard({
  receipt,
  today,
  savedOnDevice,
  appointment,
  fixedUnitName,
  busy,
  onView,
  onSave,
  onDelete,
}: ReceiptCardProps) {
  const retention = describeReceiptRetention(receipt.delivered_at, today);
  const kind = fileKindLabel(receipt.mime_type);

  return (
    <article className="flex flex-col gap-3 rounded-xl border-2 border-neutral-300 bg-white p-4">
      <span className="inline-flex w-fit items-center rounded-full border-2 border-neutral-700 bg-white px-3 py-1 text-sm font-bold text-neutral-900">
        Anexado por você
      </span>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <p className="text-sm font-semibold uppercase tracking-wide text-green-800">Entrega</p>
          <h3 className="text-xl font-bold text-neutral-950">{formatIsoDateBR(receipt.delivered_at)}</h3>
        </div>
        <span className="rounded-full bg-neutral-100 px-3 py-1 text-sm font-bold text-neutral-900">
          {kind} · {formatFileSize(receipt.file_size_bytes)}
        </span>
      </div>

      <p
        className={`rounded-lg border-l-4 p-3 text-base font-semibold ${
          retention.withinMandatoryPeriod
            ? "border-green-800 bg-green-50 text-green-950"
            : "border-neutral-400 bg-neutral-100 text-neutral-900"
        }`}
      >
        {retention.withinMandatoryPeriod
          ? `Guardar até ${formatIsoDateBR(retention.keepUntil)} — para os órgãos de fiscalização`
          : `Guarda mínima de 1 ano cumprida em ${formatIsoDateBR(retention.keepUntil)}`}
      </p>

      {appointment && (
        <p className="text-base text-neutral-900">
          <span className="font-semibold">Agendamento:</span> {appointmentLabel(appointment, fixedUnitName)}
        </p>
      )}
      {receipt.notes && <p className="text-base text-neutral-800">Obs.: {receipt.notes}</p>}

      {savedOnDevice ? (
        <p className="inline-flex w-fit items-center gap-1.5 rounded-md bg-green-800 px-2 py-1 text-sm font-bold text-white">
          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4">
            <path d="M20 6L9 17l-5-5" {...stroke} />
          </svg>
          Salvo no aparelho (abre sem internet)
        </p>
      ) : (
        <button
          type="button"
          onClick={onSave}
          disabled={busy}
          className="min-h-12 w-full rounded-lg border-2 border-green-800 px-4 text-base font-semibold text-green-950 hover:bg-green-50 focus:outline-none focus:ring-4 focus:ring-green-800/30 disabled:opacity-60"
        >
          Salvar no aparelho
        </button>
      )}

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onView}
          disabled={busy}
          className="min-h-12 rounded-lg bg-green-800 px-3 text-base font-semibold text-white hover:bg-green-900 focus:outline-none focus:ring-4 focus:ring-green-800/40 disabled:opacity-60"
        >
          {busy ? "Abrindo…" : "Ver comprovante"}
        </button>
        <button
          type="button"
          onClick={onDelete}
          disabled={busy}
          className="min-h-12 rounded-lg border-2 border-red-800 px-3 text-base font-semibold text-red-900 hover:bg-red-50 focus:outline-none focus:ring-4 focus:ring-red-800/30 disabled:opacity-60"
        >
          Excluir
        </button>
      </div>
    </article>
  );
}
