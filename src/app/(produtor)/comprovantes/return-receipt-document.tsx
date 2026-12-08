"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { BrandLogo } from "@/components/brand-logo";
import { ReceiptQr, appOrigin } from "@/components/receipt-qr";
import { SignatureImage } from "@/components/signature";
import { formatCpfCnpj } from "@/domain/cpf-cnpj";
import { CONTAMINATED_NOTICE, deliveredByName } from "@/domain/receiving-groups";
import { FIXED_UNIT } from "@/lib/agenda/fixed-unit";
import { formatIsoDateBR } from "@/lib/nfe/deadline-view";
import type { LocalReturnReceipt } from "@/lib/offline/db";
import {
  cancellationText,
  issuedDateTime,
  receiptLocation,
  receiptPrintTitle,
  receiptSections,
  returnReceiptRetention,
  showsContaminatedNotice,
} from "@/lib/receipts/return-receipt-view";

/** Classe no `<body>` enquanto o documento está aberto: o CSS de impressão mostra só ele. */
export const PRINTING_BODY_CLASS = "printing-receipt";

interface ReturnReceiptDocumentProps {
  receipt: LocalReturnReceipt;
  today: string;
  onClose: () => void;
}

/** Corpo do Comprovante no formato do Talão (também usado na impressão / PDF). */
export function ReturnReceiptSheet({
  receipt,
  today,
  origin = appOrigin(),
}: {
  receipt: LocalReturnReceipt;
  today: string;
  /** Domínio do app para o QR (padrão: o do aparelho). */
  origin?: string;
}) {
  const cancelled = receipt.status === "cancelled";
  const retention = returnReceiptRetention(receipt, today);
  const sections = receiptSections(receipt);

  return (
    <article className="receipt-sheet relative flex flex-col gap-4 bg-white p-5 text-neutral-950">
      {cancelled && (
        <p className="rounded-lg border-4 border-red-700 p-3 text-center text-2xl font-extrabold tracking-widest text-red-800">
          CANCELADO
        </p>
      )}

      <header className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-neutral-900 pb-3">
        <div className="flex items-start gap-3">
          <BrandLogo size="sm" eager />
          <div className="flex flex-col">
            <h2 className="text-lg font-extrabold uppercase leading-tight text-green-900">Comprovante de Devolução</h2>
            <p className="text-sm font-semibold uppercase leading-tight text-green-900">de embalagens vazias de defensivos agrícolas</p>
            <p className="text-xs text-neutral-800">{FIXED_UNIT.organization}</p>
            <p className="text-xs text-neutral-800">
              {FIXED_UNIT.address} · {FIXED_UNIT.municipality}
              {FIXED_UNIT.phone ? ` · ${FIXED_UNIT.phone}` : ""}
            </p>
          </div>
        </div>
        <p className="text-right text-lg font-extrabold tabular-nums text-red-800">{receipt.receipt_number}</p>
      </header>

      <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-base sm:grid-cols-2">
        <div>
          <dt className="inline font-semibold">Produtor: </dt>
          <dd className="inline">{receipt.producer_name}</dd>
        </div>
        <div>
          <dt className="inline font-semibold">CPF/CNPJ: </dt>
          <dd className="inline tabular-nums">{receipt.producer_cpf_cnpj ? formatCpfCnpj(receipt.producer_cpf_cnpj) : "—"}</dd>
        </div>
        <div>
          <dt className="inline font-semibold">Município: </dt>
          <dd className="inline">{receipt.producer_municipality}</dd>
        </div>
        <div>
          <dt className="inline font-semibold">Data: </dt>
          <dd className="inline tabular-nums">{issuedDateTime(receipt)}</dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="inline font-semibold">Local de recebimento: </dt>
          <dd className="inline">
            {receiptLocation(receipt)}
            {receipt.location_address ? ` (${receipt.location_address})` : ""}
          </dd>
        </div>
      </dl>

      {sections.map((section) => (
        <section key={section.group} className="receipt-group flex flex-col gap-1">
          <h3 className="border-b border-neutral-900 text-base font-bold uppercase">
            Embalagens {section.label.toLowerCase()}
          </h3>
          <ul className="flex flex-col">
            {section.lines.map((line) => (
              <li key={line} className="border-b border-dotted border-neutral-400 py-1 text-base tabular-nums">
                {line}
              </li>
            ))}
          </ul>
          <p className="text-right text-sm font-semibold tabular-nums">Total: {section.total}</p>
        </section>
      ))}

      <dl className="flex flex-col gap-1 text-base">
        <div>
          <dt className="inline font-semibold">Recebido por: </dt>
          <dd className="inline">{receipt.issued_by_name}</dd>
        </div>
        {receipt.carrier_name && (
          <div>
            <dt className="inline font-semibold">Devolvido por: </dt>
            <dd className="inline">
              {receipt.carrier_name}
              {receipt.carrier_document ? ` · CPF/RG ${receipt.carrier_document}` : ""}
            </dd>
          </div>
        )}
        {receipt.notes && (
          <div>
            <dt className="inline font-semibold">Observações: </dt>
            <dd className="inline">{receipt.notes}</dd>
          </div>
        )}
      </dl>

      {(receipt.delivered_signature || receipt.received_signature) && (
        <div className="receipt-group grid grid-cols-2 gap-4">
          {[
            {
              path: receipt.delivered_signature,
              role: "Devolvido por",
              name: deliveredByName(receipt.carrier_name, receipt.producer_name),
            },
            { path: receipt.received_signature, role: "Recebido por", name: receipt.issued_by_name },
          ].map((signature) =>
            signature.path ? (
              <figure key={signature.role} className="flex flex-col">
                <SignatureImage path={signature.path} label={`Assinatura — ${signature.role}: ${signature.name}`} />
                <figcaption className="border-t border-neutral-900 pt-1 text-center text-sm">
                  {signature.role}: {signature.name}
                </figcaption>
              </figure>
            ) : (
              <span key={signature.role} />
            ),
          )}
        </div>
      )}

      {showsContaminatedNotice(receipt) && (
        <p className="border-2 border-neutral-900 p-2 text-sm font-bold">Atenção: {CONTAMINATED_NOTICE}</p>
      )}

      <div className="receipt-group flex items-center gap-3 border-t-2 border-neutral-900 pt-3">
        <ReceiptQr code={receipt.verification_code} origin={origin} className="w-32 shrink-0" />
        <p className="text-sm">
          <strong>Conferência:</strong> aponte a câmera para o QR para ver se este comprovante é válido. Código de
          verificação: <span className="font-mono">{receipt.verification_code}</span>
        </p>
      </div>

      {cancelled ? (
        <p className="text-sm font-semibold text-red-900">{cancellationText(receipt)}</p>
      ) : (
        <p className="text-sm text-neutral-900">
          Guarde este comprovante por no mínimo 1 ano após a entrega (até {formatIsoDateBR(retention.keepUntil)}) para
          apresentar, quando necessário, aos órgãos de fiscalização.
        </p>
      )}
    </article>
  );
}

/**
 * Abre o Comprovante em tela cheia com "Salvar em PDF / Imprimir" (impressão
 * do próprio navegador; sem biblioteca, funciona sem internet). Fica num
 * portal direto no `<body>`: o CSS de impressão esconde o resto da página.
 */
export function ReturnReceiptDocument({ receipt, today, onClose }: ReturnReceiptDocumentProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    document.body.classList.add(PRINTING_BODY_CLASS);
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.classList.remove(PRINTING_BODY_CLASS);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  function print() {
    // O título da janela vira o nome sugerido do arquivo ao "Salvar como PDF".
    const previous = document.title;
    const restore = () => {
      document.title = previous;
      window.removeEventListener("afterprint", restore);
    };
    document.title = receiptPrintTitle(receipt);
    window.addEventListener("afterprint", restore);
    window.print();
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={receiptPrintTitle(receipt)}
      className="receipt-print-root fixed inset-0 z-50 overflow-y-auto bg-neutral-200"
    >
      <div className="no-print sticky top-0 z-10 flex flex-col gap-2 bg-white p-3 shadow sm:flex-row sm:justify-end">
        <button
          type="button"
          onClick={print}
          className="min-h-12 rounded-full bg-green-800 px-4 text-base font-semibold text-white hover:bg-green-900 focus:outline-none focus:ring-4 focus:ring-green-800/40"
        >
          Salvar em PDF / Imprimir
        </button>
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          className="min-h-12 rounded-lg border-2 border-neutral-800 px-4 text-base font-semibold text-neutral-950 hover:bg-neutral-100 focus:outline-none focus:ring-4 focus:ring-neutral-800/30"
        >
          Fechar
        </button>
      </div>
      <p className="no-print mx-auto max-w-2xl px-4 pt-3 text-sm text-neutral-900">
        Para guardar como arquivo, toque em <strong>Salvar em PDF / Imprimir</strong> e escolha <strong>Salvar como PDF</strong>.
      </p>
      <div className="mx-auto max-w-2xl p-4 print:max-w-none print:p-0">
        <ReturnReceiptSheet receipt={receipt} today={today} />
      </div>
    </div>,
    document.body,
  );
}
