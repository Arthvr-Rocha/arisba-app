"use client";

import { ReceiptQr, appOrigin } from "@/components/receipt-qr";
import { CONTAMINATED_NOTICE } from "@/domain/receiving-groups";
import { formatIsoDateBR } from "@/lib/nfe/deadline-view";
import type { LocalReturnReceipt } from "@/lib/offline/db";
import {
  cancellationText,
  issuedDateTime,
  receiptLocation,
  receiptSections,
  returnReceiptRetention,
  showsContaminatedNotice,
} from "@/lib/receipts/return-receipt-view";

interface ReturnReceiptCardProps {
  receipt: LocalReturnReceipt;
  today: string;
  onOpen: () => void;
  /** Domínio do app para o QR (padrão: o do aparelho). */
  origin?: string;
}

/**
 * Comprovante de Devolução emitido pela ARISBA no Check-in (via do Produtor).
 * Vem do aparelho: abre sem internet. Cancelado continua visível, marcado.
 */
export function ReturnReceiptCard({ receipt, today, onOpen, origin = appOrigin() }: ReturnReceiptCardProps) {
  const cancelled = receipt.status === "cancelled";
  const retention = returnReceiptRetention(receipt, today);
  const sections = receiptSections(receipt);

  return (
    <article
      className={`flex flex-col gap-3 rounded-xl border-2 bg-white p-4 ${cancelled ? "border-red-700" : "border-green-800"}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <span className="inline-flex items-center rounded-full bg-green-800 px-3 py-1 text-sm font-bold text-white">
          Emitido pela ARISBA
        </span>
        {cancelled ? (
          <span className="inline-flex items-center rounded-full border-2 border-red-700 bg-red-50 px-3 py-1 text-sm font-bold text-red-900">
            CANCELADO
          </span>
        ) : (
          <span className="inline-flex items-center rounded-full border-2 border-green-800 bg-green-50 px-3 py-1 text-sm font-bold text-green-950">
            Válido
          </span>
        )}
      </div>

      <div className="flex flex-col gap-0.5">
        <p className="text-sm font-semibold uppercase tracking-wide text-green-800">Comprovante de Devolução</p>
        <h3 className="text-xl font-bold tabular-nums text-neutral-950">{receipt.receipt_number}</h3>
        <p className="text-base text-neutral-900">
          {issuedDateTime(receipt)} · {receiptLocation(receipt)}
        </p>
      </div>

      {cancelled && (
        <p role="note" className="rounded-lg border-2 border-red-700 bg-red-50 p-3 text-base text-red-900">
          {cancellationText(receipt)}
        </p>
      )}

      <dl className="flex flex-col gap-2">
        {sections.map((section) => (
          <div key={section.group} className="rounded-lg bg-neutral-100 p-2">
            <dt className="text-sm font-bold text-neutral-950">
              {section.label} · {section.total}
            </dt>
            <dd className="text-base text-neutral-900">{section.lines.join(" · ")}</dd>
          </div>
        ))}
      </dl>

      <p className="text-base text-neutral-900">
        Recebido por <strong>{receipt.issued_by_name}</strong>
        {receipt.carrier_name ? (
          <>
            {" "}
            · Devolvido por <strong>{receipt.carrier_name}</strong>
          </>
        ) : null}
      </p>
      {receipt.notes && <p className="text-base text-neutral-800">Obs.: {receipt.notes}</p>}

      {showsContaminatedNotice(receipt) && (
        <p className="rounded-lg border-l-4 border-amber-600 bg-amber-50 p-3 text-base font-semibold text-neutral-950">
          {CONTAMINATED_NOTICE}
        </p>
      )}

      {!cancelled && (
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
      )}

      <div className="flex items-center gap-3 rounded-lg border-2 border-neutral-300 p-2">
        <ReceiptQr code={receipt.verification_code} origin={origin} className="w-28 shrink-0" />
        <p className="text-sm text-neutral-900">
          <strong>Para o fiscal:</strong> aponte a câmera do celular para o QR e confira se o comprovante é válido. Funciona
          mesmo com este aparelho sem internet.
        </p>
      </div>

      <p className="inline-flex w-fit items-center rounded-md bg-green-800 px-2 py-1 text-sm font-bold text-white">
        Salvo no aparelho (abre sem internet)
      </p>

      <button
        type="button"
        onClick={onOpen}
        className="min-h-12 w-full rounded-full bg-green-800 px-4 text-base font-semibold text-white hover:bg-green-900 focus:outline-none focus:ring-4 focus:ring-green-800/40"
      >
        Abrir comprovante / Salvar em PDF
      </button>
    </article>
  );
}
