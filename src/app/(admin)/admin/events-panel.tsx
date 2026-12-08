"use client";

import { RevealItem, RevealList } from "@/components/motion-ui";
import { useMemo, useState } from "react";
import { useConfirmDialog } from "@/components/confirm-dialog";
import { formatWeekdayDate } from "@/lib/agenda/agenda-view";
import type { AdminService } from "@/lib/admin/admin-service";
import type { AdminAppointment, AdminEvent } from "@/lib/admin/admin-types";
import {
  EVENT_VIEW_LABEL,
  emptyEventLoad,
  eventLoads,
  filterEvents,
  formatTimeRange,
  type EventView,
} from "@/lib/admin/admin-view";
import { ActiveBadge, Notice, dangerButton, primaryButton, secondaryButton } from "./admin-ui";
import { EventFormDialog } from "./event-form-dialog";

interface EventsPanelProps {
  service: AdminService;
  events: readonly AdminEvent[];
  appointments: readonly AdminAppointment[];
  today: string;
  online: boolean;
  /** Recarrega tudo do servidor (RIs e agendamentos) depois de salvar. */
  onChanged: () => Promise<void>;
}

const VIEWS = Object.keys(EVENT_VIEW_LABEL) as EventView[];

/**
 * Gestão de Recebimentos Itinerantes: listar, criar, editar, desativar e reativar (sem apagar).
 * Operador ARISBA só consulta a lista e a carga por RI (as ações são do Gestor).
 */
export function EventsPanel({ service, events, appointments, today, online, onChanged }: EventsPanelProps) {
  const canManage = service.permissions.manageEvents;
  const [view, setView] = useState<EventView>("upcoming_active");
  const [editing, setEditing] = useState<AdminEvent | "new" | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const { confirm, dialog } = useConfirmDialog();

  const visible = useMemo(() => filterEvents(events, view, today), [events, view, today]);
  const loads = useMemo(() => eventLoads(appointments), [appointments]);

  async function toggleActive(event: AdminEvent) {
    const scheduled = loads.get(event.id)?.scheduledCount ?? 0;
    if (event.is_active) {
      const proceed = await confirm({
        title: `Desativar o RI de ${event.municipality}?`,
        message:
          scheduled > 0
            ? `${scheduled} ${scheduled === 1 ? "agendamento ainda está" : "agendamentos ainda estão"} como Agendado neste RI. ` +
              "Eles continuam registrados, mas o RI some da agenda dos produtores. Avise quem já agendou."
            : "O RI some da agenda dos produtores. O histórico fica guardado e você pode reativar depois.",
        confirmLabel: "Desativar RI",
        tone: "danger",
      });
      if (!proceed) return;
    }

    setBusyId(event.id);
    setMessage(null);
    const result = await service.setEventActive(event, !event.is_active);
    if (result.ok) {
      await onChanged();
      setMessage({ tone: "success", text: result.data.is_active ? "RI reativado." : "RI desativado." });
    } else {
      setMessage({ tone: "error", text: result.message });
    }
    setBusyId(null);
  }

  async function handleSaved(saved: AdminEvent) {
    const created = editing === "new";
    setEditing(null);
    await onChanged();
    setMessage({ tone: "success", text: created ? `RI de ${saved.municipality} publicado.` : "Alterações salvas." });
  }

  return (
    <section aria-labelledby="ris-titulo" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="ris-titulo" className="text-2xl font-bold text-neutral-950">
            Recebimentos Itinerantes
          </h2>
          <p className="text-base text-neutral-800">
            {canManage
              ? "Desativar tira o RI da agenda dos produtores sem apagar o histórico."
              : "Consulta dos RIs e da carga prevista. Criar, editar e desativar RIs é com o Gestor ARISBA."}
          </p>
        </div>
        {canManage && (
          <button type="button" onClick={() => setEditing("new")} disabled={!online} className={`${primaryButton} w-full sm:w-auto`}>
            + Novo RI
          </button>
        )}
      </div>

      <label className="flex flex-col gap-1 text-base font-semibold text-neutral-950 sm:max-w-xs">
        Mostrar
        <select
          value={view}
          onChange={(change) => setView(change.target.value as EventView)}
          className="min-h-12 rounded-lg border-2 border-neutral-700 bg-white px-3 text-base"
        >
          {VIEWS.map((option) => (
            <option key={option} value={option}>
              {EVENT_VIEW_LABEL[option]}
            </option>
          ))}
        </select>
      </label>

      {message && <Notice tone={message.tone}>{message.text}</Notice>}

      {visible.length === 0 ? (
        <p className="rounded-xl border-2 border-dashed border-neutral-400 p-6 text-center text-base text-neutral-800">
          Nenhum RI nesta visão.
        </p>
      ) : (
        <RevealList className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {visible.map((event) => {
            const load = loads.get(event.id) ?? emptyEventLoad();
            const past = event.event_date < today;
            return (
              <RevealItem
                key={event.id}
                className={`flex flex-col gap-3 rounded-xl border-2 bg-white p-4 ${event.is_active ? "border-neutral-300" : "border-dashed border-neutral-400"}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-col">
                    <p className="text-sm font-semibold uppercase tracking-wide text-green-800">{event.municipality}</p>
                    <h3 className="text-lg font-bold text-neutral-950">{event.location_name}</h3>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {past && (
                      <span className="inline-flex items-center rounded-full border border-neutral-600 bg-white px-3 py-1 text-sm font-bold text-neutral-900">
                        Já aconteceu
                      </span>
                    )}
                    <ActiveBadge active={event.is_active} />
                  </div>
                </div>
                <dl className="grid grid-cols-1 gap-1 text-base text-neutral-900">
                  <div>
                    <dt className="sr-only">Data</dt>
                    <dd className="font-semibold">{formatWeekdayDate(event.event_date)}</dd>
                  </div>
                  <div>
                    <dt className="sr-only">Horário</dt>
                    <dd>{formatTimeRange(event.start_time, event.end_time)}</dd>
                  </div>
                  <div>
                    <dt className="sr-only">Endereço</dt>
                    <dd>{event.address}</dd>
                  </div>
                  {event.notes && (
                    <div>
                      <dt className="sr-only">Observações</dt>
                      <dd className="text-neutral-800">{event.notes}</dd>
                    </div>
                  )}
                </dl>
                <p className="rounded-lg bg-neutral-100 p-3 text-base text-neutral-950">
                  <strong>{load.activeCount}</strong> {load.activeCount === 1 ? "agendamento ativo" : "agendamentos ativos"} ·{" "}
                  <strong>{load.volumes.total}</strong> embalagens previstas
                  {load.activeCount > 0 && (
                    <span className="block text-sm text-neutral-800">
                      Laváveis {load.volumes.lavaveis} · Não laváveis {load.volumes.nao_lavaveis} · Tampas/secundárias{" "}
                      {load.volumes.tampas_secundarias}
                    </span>
                  )}
                </p>
                {canManage && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button type="button" onClick={() => setEditing(event)} disabled={!online} className={secondaryButton}>
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleActive(event)}
                      disabled={!online || busyId === event.id}
                      className={event.is_active ? dangerButton : primaryButton}
                    >
                      {busyId === event.id ? "Salvando…" : event.is_active ? "Desativar" : "Reativar"}
                    </button>
                  </div>
                )}
              </RevealItem>
            );
          })}
        </RevealList>
      )}

      {canManage && editing && (
        <EventFormDialog
          service={service}
          event={editing === "new" ? null : editing}
          appointments={appointments}
          today={today}
          online={online}
          onSaved={(saved) => void handleSaved(saved)}
          onClose={() => setEditing(null)}
        />
      )}
      {dialog}
    </section>
  );
}
