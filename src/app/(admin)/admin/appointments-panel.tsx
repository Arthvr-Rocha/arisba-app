"use client";

import { CountUp, RevealItem, RevealList } from "@/components/motion-ui";
import { useMemo, useState } from "react";
import { useConfirmDialog } from "@/components/confirm-dialog";
import { phoneHref } from "@/lib/agenda/fixed-unit";
import type { AdminService } from "@/lib/admin/admin-service";
import { ReturnReceiptDocument } from "@/components/return-receipt-document";
import { SignatureImage } from "@/components/signature";
import {
  currentReceipt,
  lastCancelledReceipt,
  type AdminAppointment,
  type AdminReceipt,
  type AdminEvent,
  type AppointmentStatus,
} from "@/lib/admin/admin-types";
import {
  ADMIN_STATUS_LABEL,
  EMPTY_FILTERS,
  FIXED_UNIT_MUNICIPALITY,
  appointmentVolumes,
  destinationFilterValue,
  destinationOf,
  filterAppointments,
  formatBahiaDateTime,
  formatPhoneBR,
  hasActiveFilters,
  municipalityOptions,
  parseDestinationFilter,
  sortAppointments,
  summarizeAppointments,
  type AppointmentFilters,
} from "@/lib/admin/admin-view";
import { XLSX_MIME_TYPE } from "@/lib/admin/xlsx";
import { deliveredByName, describeLine, sortLines } from "@/domain/receiving-groups";
import { formatIsoDateBR } from "@/lib/nfe/deadline-view";
import { Notice, StatusBadge, dangerButton, labelClass, primaryButton, secondaryButton } from "./admin-ui";
import { CheckInDialog } from "./check-in-dialog";

interface AppointmentsPanelProps {
  service: AdminService;
  events: readonly AdminEvent[];
  appointments: readonly AdminAppointment[];
  today: string;
  online: boolean;
  onAppointmentChanged: (appointment: AdminAppointment) => void;
  /** Nome de quem está logado: assina "Recebido por" no Check-in. */
  staffName?: string;
}

const STATUS_OPTIONS: (AppointmentStatus | "all")[] = ["all", "scheduled", "checked_in", "cancelled"];
const selectClass = "min-h-12 w-full rounded-lg border-2 border-neutral-700 bg-white px-3 text-base text-neutral-950";

/** Baixa a planilha (.xlsx) e revoga o Object URL depois que o navegador iniciou o download. */
function downloadSpreadsheet(content: Uint8Array<ArrayBuffer>, filename: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: XLSX_MIME_TYPE }));
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

/** Assinaturas do Comprovante (Comprovantes antigos, de antes das assinaturas, não têm). */
function ReceiptSignatures({ receipt, deliveredBy }: { receipt: AdminReceipt; deliveredBy: string }) {
  if (!receipt.delivered_signature && !receipt.received_signature) return null;
  return (
    <div className="grid max-w-md grid-cols-2 gap-2">
      {receipt.delivered_signature && (
        <figure className="rounded border border-neutral-300 bg-white p-1">
          <SignatureImage path={receipt.delivered_signature} label={`Assinatura de quem entregou: ${deliveredBy}`} />
          <figcaption className="text-xs text-neutral-800">Devolvido por {deliveredBy}</figcaption>
        </figure>
      )}
      {receipt.received_signature && (
        <figure className="rounded border border-neutral-300 bg-white p-1">
          <SignatureImage path={receipt.received_signature} label={`Assinatura de quem recebeu: ${receipt.issued_by_name}`} />
          <figcaption className="text-xs text-neutral-800">Recebido por {receipt.issued_by_name}</figcaption>
        </figure>
      )}
    </div>
  );
}

/** Comprovante do Agendamento: número, quem recebeu, linhas e Portador; ou o último cancelado. */
function ReceiptSummary({ appointment, today }: { appointment: AdminAppointment; today: string }) {
  const [documentOpen, setDocumentOpen] = useState(false);
  const receipt = currentReceipt(appointment);
  if (receipt) {
    const issuedAt = formatBahiaDateTime(receipt.issued_at);
    return (
      <div className="flex flex-col gap-1 rounded-lg border-2 border-green-800 bg-green-50 p-3 text-base text-neutral-950">
        <p>
          Comprovante <strong className="tabular-nums">{receipt.receipt_number}</strong> · válido
        </p>
        <p className="text-sm text-neutral-900">
          Recebido por {receipt.issued_by_name}
          {issuedAt ? ` em ${issuedAt}` : ""}
          {receipt.carrier_name
            ? ` · Devolvido por ${receipt.carrier_name}${receipt.carrier_document ? ` (${receipt.carrier_document})` : ""}`
            : ""}
        </p>
        <p className="text-sm text-neutral-900">{sortLines(receipt.items).map(describeLine).join(" · ")}</p>
        {receipt.notes && <p className="text-sm text-neutral-900">Obs. do Check-in: {receipt.notes}</p>}
        <ReceiptSignatures receipt={receipt} deliveredBy={deliveredByName(receipt.carrier_name, appointment.producer?.name)} />
        <button
          type="button"
          onClick={() => setDocumentOpen(true)}
          aria-label={`Abrir o Comprovante ${receipt.receipt_number} para salvar em PDF ou imprimir`}
          className="mt-1 min-h-12 self-start rounded-full border-2 border-green-800 bg-white px-4 text-base font-semibold text-green-900 hover:bg-green-100 focus:outline-none focus:ring-4 focus:ring-green-800/40"
        >
          Abrir comprovante / Salvar em PDF
        </button>
        {documentOpen && <ReturnReceiptDocument receipt={receipt} today={today} onClose={() => setDocumentOpen(false)} />}
      </div>
    );
  }
  const cancelled = lastCancelledReceipt(appointment);
  if (!cancelled) return null;
  const cancelledAt = formatBahiaDateTime(cancelled.cancelled_at);
  return (
    <p className="text-sm text-neutral-800">
      Comprovante {cancelled.receipt_number} cancelado
      {cancelled.cancelled_by_name ? ` por ${cancelled.cancelled_by_name}` : ""}
      {cancelledAt ? ` em ${cancelledAt}` : ""}.
    </p>
  );
}

function SummaryCard({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="flex flex-col gap-1 surface-card p-3">
      <span className="text-sm font-semibold text-neutral-800">{label}</span>
      <span className="text-2xl font-bold tabular-nums text-neutral-950">
        <CountUp value={value} />
      </span>
      {hint && <span className="text-xs text-neutral-800">{hint}</span>}
    </div>
  );
}

/** Agendamentos: filtros combináveis, totais para dimensionar caminhão/equipe, check-in e planilha. */
export function AppointmentsPanel({
  service,
  events,
  appointments,
  today,
  online,
  onAppointmentChanged,
  staffName = "Equipe ARISBA",
}: AppointmentsPanelProps) {
  const canCancel = service.permissions.cancelAppointments;
  const [filters, setFilters] = useState<AppointmentFilters>(EMPTY_FILTERS);
  const [checkingIn, setCheckingIn] = useState<AdminAppointment | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const { confirm, dialog } = useConfirmDialog();

  const filtered = useMemo(() => sortAppointments(filterAppointments(appointments, filters)), [appointments, filters]);
  const summary = useMemo(() => summarizeAppointments(filtered), [filtered]);
  const municipalities = useMemo(() => municipalityOptions(events, appointments), [events, appointments]);
  const eventOptions = useMemo(
    () => [...events].sort((a, b) => b.event_date.localeCompare(a.event_date) || a.municipality.localeCompare(b.municipality, "pt-BR")),
    [events],
  );

  const update = (patch: Partial<AppointmentFilters>) => setFilters((current) => ({ ...current, ...patch }));

  async function runAction(
    appointment: AdminAppointment,
    action: () => ReturnType<AdminService["cancelAppointment"]>,
    success: string,
  ) {
    setBusyId(appointment.id);
    setMessage(null);
    const result = await action();
    setBusyId(null);
    if (result.ok) {
      onAppointmentChanged(result.data);
      setMessage({ tone: "success", text: success });
    } else {
      setMessage({ tone: "error", text: result.message });
    }
  }

  async function undoCheckIn(appointment: AdminAppointment) {
    const receipt = currentReceipt(appointment);
    const proceed = await confirm({
      title: "Desfazer o check-in?",
      message:
        `O agendamento de ${appointment.producer?.name || "produtor"} volta para Agendado` +
        (receipt
          ? ` e o Comprovante ${receipt.receipt_number} fica CANCELADO (não é apagado). Um novo Check-in emite outro Comprovante, com número novo.`
          : "."),
      confirmLabel: "Desfazer check-in",
    });
    if (!proceed) return;
    setBusyId(appointment.id);
    setMessage(null);
    const result = await service.undoCheckIn(appointment);
    setBusyId(null);
    if (result.ok) {
      onAppointmentChanged(result.data.appointment);
      setMessage({
        tone: "success",
        text: result.data.cancelledReceiptNumber
          ? `Check-in desfeito. Comprovante ${result.data.cancelledReceiptNumber} cancelado.`
          : "Check-in desfeito.",
      });
    } else {
      setMessage({ tone: "error", text: result.message });
    }
  }

  async function cancel(appointment: AdminAppointment) {
    const proceed = await confirm({
      title: "Cancelar este agendamento?",
      message: `${appointment.producer?.name || "Produtor"} · ${destinationOf(appointment).label} · ${formatIsoDateBR(appointment.scheduled_date)}. O registro fica no histórico como Cancelado.`,
      confirmLabel: "Cancelar agendamento",
      cancelLabel: "Voltar",
      tone: "danger",
    });
    if (proceed) await runAction(appointment, () => service.cancelAppointment(appointment), "Agendamento cancelado.");
  }

  function exportSpreadsheet() {
    const result = service.exportAppointmentsXlsx(filtered);
    if (result.ok) downloadSpreadsheet(result.data.content, result.data.filename);
    else setMessage({ tone: "error", text: result.message });
  }

  return (
    <section aria-labelledby="agendamentos-titulo" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="agendamentos-titulo" className="text-2xl font-bold text-neutral-950">
          Agendamentos
        </h2>
        {service.permissions.exportSpreadsheet && (
          <button type="button" onClick={exportSpreadsheet} disabled={filtered.length === 0} className={`${primaryButton} w-full sm:w-auto`}>
            Exportar planilha (Excel)
          </button>
        )}
      </div>

      <fieldset className="grid grid-cols-1 gap-3 rounded-xl border-2 border-neutral-300 bg-neutral-50 p-4 sm:grid-cols-2 lg:grid-cols-5">
        <legend className="px-1 text-base font-bold text-neutral-950">Filtros</legend>
        <label className={`${labelClass} lg:col-span-2`}>
          Destino
          <select
            value={destinationFilterValue(filters.destination)}
            onChange={(change) => update({ destination: parseDestinationFilter(change.target.value) })}
            className={selectClass}
          >
            <option value="all">Todos</option>
            <option value="fixed_unit">Unidade Fixa ({FIXED_UNIT_MUNICIPALITY})</option>
            <option value="events">Todos os RIs</option>
            {eventOptions.map((event) => (
              <option key={event.id} value={`event:${event.id}`}>
                RI {formatIsoDateBR(event.event_date)} — {event.municipality} ({event.location_name})
                {event.is_active ? "" : " · desativado"}
              </option>
            ))}
          </select>
        </label>
        <label className={labelClass}>
          Município (destino ou produtor)
          <select
            value={filters.municipality ?? ""}
            onChange={(change) => update({ municipality: change.target.value || null })}
            className={selectClass}
          >
            <option value="">Todos</option>
            {municipalities.map((municipality) => (
              <option key={municipality} value={municipality}>
                {municipality}
              </option>
            ))}
          </select>
        </label>
        <label className={labelClass}>
          Status
          <select
            value={filters.status}
            onChange={(change) => update({ status: change.target.value as AppointmentFilters["status"] })}
            className={selectClass}
          >
            {STATUS_OPTIONS.map((status) => (
              <option key={status} value={status}>
                {status === "all" ? "Todos" : ADMIN_STATUS_LABEL[status]}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-3 sm:col-span-2 lg:col-span-1 lg:grid-cols-1">
          <label className={labelClass}>
            De
            <input
              type="date"
              value={filters.from ?? ""}
              max={filters.to ?? undefined}
              onChange={(change) => update({ from: change.target.value || null })}
              className={selectClass}
            />
          </label>
          <label className={labelClass}>
            Até
            <input
              type="date"
              value={filters.to ?? ""}
              min={filters.from ?? undefined}
              onChange={(change) => update({ to: change.target.value || null })}
              className={selectClass}
            />
          </label>
        </div>
        <label className={`${labelClass} sm:col-span-2 lg:col-span-2`}>
          Nº do Comprovante
          <input
            type="search"
            inputMode="numeric"
            autoComplete="off"
            placeholder="ex.: 1542 ou ARISBA-2026-001542"
            value={filters.receipt}
            onChange={(change) => update({ receipt: change.target.value })}
            className={selectClass}
          />
        </label>
        <div className="flex flex-wrap items-end gap-2 sm:col-span-2 lg:col-span-3">
          <button type="button" onClick={() => update({ from: today, to: today })} className={secondaryButton}>
            Só hoje
          </button>
          <button type="button" onClick={() => setFilters(EMPTY_FILTERS)} disabled={!hasActiveFilters(filters)} className={secondaryButton}>
            Limpar filtros
          </button>
        </div>
      </fieldset>

      <div aria-live="polite" className="flex flex-col gap-3">
        <p className="text-base text-neutral-900">
          <strong>{filtered.length}</strong> {filtered.length === 1 ? "agendamento" : "agendamentos"} no recorte.
        </p>
        <div className="grid grid-cols-3 gap-2">
          <SummaryCard label="Agendados" value={summary.counts.scheduled} />
          <SummaryCard label="Check-in realizado" value={summary.counts.checked_in} />
          <SummaryCard label="Cancelados" value={summary.counts.cancelled} />
        </div>
        <p className="text-sm font-semibold text-neutral-800">Previsão dos Produtores (sem os cancelados), para dimensionar caminhão e equipe:</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <SummaryCard label="Laváveis" value={summary.volumes.lavaveis} />
          <SummaryCard label="Não laváveis" value={summary.volumes.nao_lavaveis} />
          <SummaryCard label="Tampas / Secundárias" value={summary.volumes.tampas_secundarias} />
          <SummaryCard label="Total de embalagens" value={summary.volumes.total} hint="Agendados + check-in" />
        </div>
      </div>

      {message && <Notice tone={message.tone}>{message.text}</Notice>}

      {filtered.length === 0 ? (
        <p className="rounded-xl border-2 border-dashed border-neutral-400 p-6 text-center text-base text-neutral-800">
          Nenhum agendamento com esses filtros.
        </p>
      ) : (
        <RevealList className="flex flex-col gap-3">
          {filtered.map((appointment) => {
            const volumes = appointmentVolumes(appointment);
            const phone = formatPhoneBR(appointment.producer?.phone ?? null);
            const tel = phoneHref(appointment.producer?.phone ?? null);
            const checkedInAt = formatBahiaDateTime(appointment.checked_in_at);
            const busy = busyId === appointment.id;
            return (
              <RevealItem key={appointment.id} className="flex flex-col gap-3 surface-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-col">
                    <p className="text-sm font-semibold text-neutral-800">
                      {formatIsoDateBR(appointment.scheduled_date)} · {destinationOf(appointment).label}
                    </p>
                    <h3 className="text-lg font-bold text-neutral-950">{appointment.producer?.name || "Produtor sem nome"}</h3>
                    <p className="text-base text-neutral-900">
                      {appointment.producer?.municipality}
                      {appointment.producer?.property_name ? ` · ${appointment.producer.property_name}` : ""}
                    </p>
                    {phone &&
                      (tel ? (
                        <a href={tel} className="inline-flex min-h-12 items-center text-base font-semibold text-green-900 underline">
                          {phone}
                        </a>
                      ) : (
                        <p className="text-base text-neutral-900">{phone}</p>
                      ))}
                  </div>
                  <StatusBadge status={appointment.status} />
                </div>

                <p className="text-base tabular-nums text-neutral-950">
                  <span className="text-neutral-800">Previsto: </span>Laváveis <strong>{volumes.lavaveis}</strong> · Não laváveis <strong>{volumes.nao_lavaveis}</strong> · Tampas/secundárias{" "}
                  <strong>{volumes.tampas_secundarias}</strong> · Total{" "}
                  <strong>{volumes.lavaveis + volumes.nao_lavaveis + volumes.tampas_secundarias}</strong>
                </p>
                {appointment.notes && <p className="text-base text-neutral-800">Obs.: {appointment.notes}</p>}
                {checkedInAt && <p className="text-sm font-semibold text-green-900">Check-in em {checkedInAt} (horário da Bahia)</p>}
                <ReceiptSummary appointment={appointment} today={today} />

                {appointment.status === "scheduled" && (
                  <div className={`grid grid-cols-1 gap-2 ${canCancel ? "sm:grid-cols-2" : "sm:max-w-xs"}`}>
                    <button
                      type="button"
                      onClick={() => setCheckingIn(appointment)}
                      disabled={!online || busy}
                      className={primaryButton}
                    >
                      Realizar check-in
                    </button>
                    {canCancel && (
                      <button type="button" onClick={() => void cancel(appointment)} disabled={!online || busy} className={dangerButton}>
                        {busy ? "Salvando…" : "Cancelar agendamento"}
                      </button>
                    )}
                  </div>
                )}
                {appointment.status === "checked_in" && (
                  <button
                    type="button"
                    onClick={() => void undoCheckIn(appointment)}
                    disabled={!online || busy}
                    className={`${secondaryButton} sm:self-start`}
                  >
                    {busy ? "Salvando…" : "Desfazer check-in"}
                  </button>
                )}
              </RevealItem>
            );
          })}
        </RevealList>
      )}

      {checkingIn && (
        <CheckInDialog
          service={service}
          staffName={staffName}
          appointment={checkingIn}
          online={online}
          onDone={({ appointment: updated, receiptNumber }) => {
            setCheckingIn(null);
            onAppointmentChanged(updated);
            setMessage({
              tone: "success",
              text: `Check-in de ${updated.producer?.name || "produtor"} registrado. Comprovante ${receiptNumber} emitido.`,
            });
          }}
          onClose={() => setCheckingIn(null)}
        />
      )}
      {dialog}
    </section>
  );
}
