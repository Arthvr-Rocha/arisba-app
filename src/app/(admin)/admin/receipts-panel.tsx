"use client";

import { useMemo, useState } from "react";
import { ReturnReceiptDocument } from "@/components/return-receipt-document";
import { formatCpfCnpj } from "@/domain/cpf-cnpj";
import { describeLine, formatKg, sortLines } from "@/domain/receiving-groups";
import type { AdminAppointment, AdminReceipt } from "@/lib/admin/admin-types";
import { FIXED_UNIT_MUNICIPALITY } from "@/lib/admin/admin-view";
import {
  EMPTY_RECEIPT_FILTERS,
  filterReceipts,
  formatTonnes,
  listReceipts,
  receiptTotals,
  type ReceiptListFilters,
  type ReceiptTotals,
} from "@/lib/admin/receipts-view";
import { formatIsoDateBR } from "@/lib/nfe/deadline-view";
import { labelClass, secondaryButton } from "./admin-ui";

const fieldClass = "min-h-12 w-full rounded-lg border-2 border-neutral-700 bg-white px-3 text-base text-neutral-950";

function hasActiveFilters(filters: ReceiptListFilters): boolean {
  return JSON.stringify(filters) !== JSON.stringify(EMPTY_RECEIPT_FILTERS);
}

function destinationLabel(receipt: AdminReceipt): string {
  return receipt.destination_type === "fixed_unit"
    ? `Unidade Fixa — ${receipt.location_municipality}`
    : `RI: ${receipt.location_municipality} — ${receipt.location_name}`;
}

function TotalsBlock({ totals, title }: { totals: ReceiptTotals; title: string }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm font-semibold uppercase tracking-wide text-green-900">{title}</p>
      <p className="text-3xl font-extrabold tabular-nums text-neutral-950">{formatTonnes(totals.kg)}</p>
      <p className="text-base tabular-nums text-neutral-900">
        {formatKg(totals.kg)} kg em <strong>{totals.count}</strong> {totals.count === 1 ? "comprovante válido" : "comprovantes válidos"}
      </p>
      {totals.unitsWithoutWeight > 0 && (
        <p className="text-sm text-neutral-800">
          + {totals.unitsWithoutWeight} un registradas sem peso (contadas em unidades no Check-in, não entram nas toneladas).
        </p>
      )}
    </div>
  );
}

/**
 * Aba "Comprovantes" do /admin: todos os Comprovantes de Devolução, um por um,
 * com pesquisa, filtros, PDF e, no final, o total de peso recebido.
 */
export function ReceiptsPanel({ appointments, today }: { appointments: readonly AdminAppointment[]; today: string }) {
  const [filters, setFilters] = useState<ReceiptListFilters>(EMPTY_RECEIPT_FILTERS);
  const [openId, setOpenId] = useState<string | null>(null);

  const all = useMemo(() => listReceipts(appointments), [appointments]);
  const filtered = useMemo(() => filterReceipts(all, filters), [all, filters]);
  const totals = useMemo(() => receiptTotals(filtered), [filtered]);
  const overall = useMemo(() => receiptTotals(all), [all]);
  const municipalities = useMemo(() => {
    const names = new Set<string>();
    for (const receipt of all) {
      if (receipt.location_municipality) names.add(receipt.location_municipality);
      if (receipt.producer_municipality) names.add(receipt.producer_municipality);
    }
    return [...names].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [all]);
  const open = openId ? all.find((receipt) => receipt.id === openId) : undefined;

  const update = (change: Partial<ReceiptListFilters>) => setFilters((current) => ({ ...current, ...change }));

  return (
    <section aria-labelledby="comprovantes-titulo" className="flex flex-col gap-4">
      <h2 id="comprovantes-titulo" className="text-2xl font-bold text-neutral-950">
        Comprovantes de Devolução
      </h2>

      <fieldset className="grid grid-cols-1 gap-3 rounded-xl border-2 border-neutral-300 bg-neutral-50 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <legend className="px-1 text-base font-bold text-neutral-950">Pesquisa e filtros</legend>
        <label className={`${labelClass} sm:col-span-2 lg:col-span-4`}>
          Pesquisar
          <input
            type="search"
            autoComplete="off"
            placeholder="Nº do Comprovante, produtor, CPF/CNPJ, local ou município"
            value={filters.query}
            onChange={(change) => update({ query: change.target.value })}
            className={fieldClass}
          />
        </label>
        <label className={labelClass}>
          Situação
          <select
            value={filters.status}
            onChange={(change) => update({ status: change.target.value as ReceiptListFilters["status"] })}
            className={fieldClass}
          >
            <option value="valid">Válidos</option>
            <option value="cancelled">Cancelados</option>
            <option value="all">Todos</option>
          </select>
        </label>
        <label className={labelClass}>
          Destino
          <select
            value={filters.destination}
            onChange={(change) => update({ destination: change.target.value as ReceiptListFilters["destination"] })}
            className={fieldClass}
          >
            <option value="all">Todos</option>
            <option value="fixed_unit">Unidade Fixa ({FIXED_UNIT_MUNICIPALITY})</option>
            <option value="events">RIs</option>
          </select>
        </label>
        <label className={labelClass}>
          Município (local ou produtor)
          <select
            value={filters.municipality ?? ""}
            onChange={(change) => update({ municipality: change.target.value || null })}
            className={fieldClass}
          >
            <option value="">Todos</option>
            {municipalities.map((municipality) => (
              <option key={municipality} value={municipality}>
                {municipality}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className={labelClass}>
            Entrega de
            <input
              type="date"
              value={filters.from ?? ""}
              max={filters.to ?? undefined}
              onChange={(change) => update({ from: change.target.value || null })}
              className={fieldClass}
            />
          </label>
          <label className={labelClass}>
            até
            <input
              type="date"
              value={filters.to ?? ""}
              min={filters.from ?? undefined}
              onChange={(change) => update({ to: change.target.value || null })}
              className={fieldClass}
            />
          </label>
        </div>
        <div className="flex flex-wrap items-end gap-2 sm:col-span-2 lg:col-span-4">
          <button
            type="button"
            onClick={() => setFilters(EMPTY_RECEIPT_FILTERS)}
            disabled={!hasActiveFilters(filters)}
            className={secondaryButton}
          >
            Limpar filtros
          </button>
        </div>
      </fieldset>

      <p aria-live="polite" className="text-base text-neutral-900">
        <strong>{filtered.length}</strong> {filtered.length === 1 ? "comprovante" : "comprovantes"} no recorte.
      </p>

      {filtered.length === 0 ? (
        <p className="rounded-xl border-2 border-dashed border-neutral-400 p-6 text-center text-base text-neutral-800">
          Nenhum comprovante com esses filtros.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {filtered.map((receipt) => {
            const own = receiptTotals([{ ...receipt, status: "valid" }]);
            const cancelled = receipt.status === "cancelled";
            return (
              <li key={receipt.id} className="flex flex-col gap-2 surface-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-col">
                    <p className="text-sm font-semibold text-neutral-800">
                      {formatIsoDateBR(receipt.scheduled_date)} · {destinationLabel(receipt)}
                    </p>
                    <h3 className="text-lg font-bold text-neutral-950">{receipt.producer_name || "Produtor sem nome"}</h3>
                    <p className="text-sm tabular-nums text-neutral-900">
                      {receipt.producer_cpf_cnpj ? formatCpfCnpj(receipt.producer_cpf_cnpj) : "CPF/CNPJ não informado"} ·{" "}
                      {receipt.producer_municipality}
                    </p>
                  </div>
                  <p className={`text-base font-bold tabular-nums ${cancelled ? "text-red-800" : "text-green-900"}`}>
                    {receipt.receipt_number} · {cancelled ? "cancelado" : "válido"}
                  </p>
                </div>
                <p className="text-sm text-neutral-900">{sortLines(receipt.items).map(describeLine).join(" · ")}</p>
                <p className="text-base font-semibold tabular-nums text-neutral-950">
                  Peso: {formatKg(own.kg)} kg
                  {own.unitsWithoutWeight > 0 ? ` (+ ${own.unitsWithoutWeight} un sem peso)` : ""}
                </p>
                <button
                  type="button"
                  onClick={() => setOpenId(receipt.id)}
                  aria-label={`Abrir o Comprovante ${receipt.receipt_number} para salvar em PDF ou imprimir`}
                  className="min-h-12 self-start rounded-full border-2 border-green-800 bg-white px-4 text-base font-semibold text-green-900 hover:bg-green-100 focus:outline-none focus:ring-4 focus:ring-green-800/40"
                >
                  Abrir comprovante / Salvar em PDF
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <section aria-label="Total de peso recebido" className="flex flex-col gap-4 rounded-xl border-2 border-green-800 bg-green-50 p-4">
        <TotalsBlock totals={totals} title={hasActiveFilters(filters) ? "Total de peso recebido no recorte" : "Total de peso recebido"} />
        {hasActiveFilters(filters) && <TotalsBlock totals={overall} title="Total geral (todos os comprovantes válidos)" />}
      </section>

      {open && <ReturnReceiptDocument receipt={open} today={today} onClose={() => setOpenId(null)} />}
    </section>
  );
}
