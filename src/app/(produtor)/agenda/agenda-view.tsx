"use client";

import { ListSkeleton } from "@/components/list-skeleton";
import { RevealItem, RevealList } from "@/components/motion-ui";
import { useEffect, useState } from "react";
import { useConfirmDialog } from "@/components/confirm-dialog";
import {
  filterEventsByMunicipality,
  initialMunicipalityFilter,
  municipalitiesOf,
  splitMyAppointments,
} from "@/lib/agenda/agenda-view";
import { FIXED_UNIT } from "@/lib/agenda/fixed-unit";
import type { LocalAppointment } from "@/lib/offline/db";
import { requestShellCache } from "@/lib/offline/session-user";
import { AppointmentCard, FixedUnitCard, ReceivingEventCard } from "./agenda-cards";
import { AppointmentForm, type AppointmentTarget } from "./appointment-form";
import { useAgenda } from "./use-agenda";

type Tab = "events" | "mine";
const ALL = "__todos__";

export function AgendaView() {
  const { state, refresh, createAppointment, cancelAppointment } = useAgenda();
  const [tab, setTab] = useState<Tab>("events");
  const [target, setTarget] = useState<AppointmentTarget | null>(null);
  /** `undefined` = ainda não escolhido (usa o município do perfil). */
  const [chosenMunicipality, setChosenMunicipality] = useState<string | null | undefined>(undefined);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const { confirm, dialog } = useConfirmDialog();

  useEffect(() => {
    requestShellCache("/agenda");
  }, []);

  const options = municipalitiesOf(state.events);
  const municipality =
    chosenMunicipality === undefined
      ? initialMunicipalityFilter(options, state.preferredMunicipality)
      : chosenMunicipality;
  const visibleEvents = filterEventsByMunicipality(state.events, municipality);
  const { upcoming, history } = splitMyAppointments(state.appointments, state.today);
  const scheduledEventIds = new Set(
    state.appointments.filter((a) => a.status === "scheduled" && a.receiving_event_id).map((a) => a.receiving_event_id),
  );

  async function confirmCancel(appointment: LocalAppointment) {
    const confirmed = await confirm({
      title: "Cancelar este agendamento?",
      message: "A ARISBA deixa de contar com estas embalagens nesta data. Você pode agendar de novo depois.",
      confirmLabel: "Cancelar agendamento",
      cancelLabel: "Manter agendamento",
      tone: "danger",
    });
    if (!confirmed) return;
    const result = await cancelAppointment(appointment.id);
    setNotice(result.ok ? { kind: "success", text: "Agendamento cancelado." } : { kind: "error", text: result.message });
  }

  if (state.phase === "signed_out") {
    return (
      <p className="rounded-lg border-2 border-neutral-400 bg-white p-4 text-lg text-neutral-950">
        Sua sessão terminou.{" "}
        <a href="/login?next=%2Fagenda" className="font-semibold underline">
          Entre novamente
        </a>{" "}
        para ver a agenda.
      </p>
    );
  }

  if (state.phase === "unavailable") {
    return (
      <p role="alert" className="rounded-lg border-2 border-red-700 bg-red-50 p-4 text-lg text-red-900">
        Não foi possível abrir a agenda neste aparelho. Atualize a página ou fale com a ARISBA.
      </p>
    );
  }

  if (target) {
    return (
      <AppointmentForm
        target={target}
        today={state.today}
        askCpfCnpj={state.needsCpfCnpj}
        onSubmit={createAppointment}
        onDone={() => {
          setTarget(null);
          setTab("mine");
          setNotice({ kind: "success", text: "Entrega agendada! Leve as embalagens preparadas conforme o Guia." });
        }}
        onCancel={() => setTarget(null)}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {state.showingCached && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-amber-600 bg-amber-50 p-3">
          <p className="text-base font-semibold text-neutral-950">Mostrando a agenda salva no aparelho.</p>
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={state.refreshing}
            className="min-h-12 rounded-lg border-2 border-neutral-900 px-4 text-base font-semibold text-neutral-950 focus:outline-none focus:ring-4 focus:ring-neutral-900/30 disabled:opacity-60"
          >
            {state.refreshing ? "Atualizando…" : "Atualizar"}
          </button>
        </div>
      )}

      {notice && (
        <p
          role={notice.kind === "error" ? "alert" : "status"}
          className={`rounded-lg border-2 p-3 text-base ${
            notice.kind === "error" ? "border-red-700 bg-red-50 text-red-900" : "border-green-800 bg-green-50 text-green-950"
          }`}
        >
          {notice.text}
        </p>
      )}

      <div role="tablist" aria-label="Agenda" className="grid grid-cols-2 gap-2">
        {(
          [
            ["events", "Recebimentos"],
            ["mine", `Meus agendamentos (${upcoming.length})`],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => {
              setTab(value);
              setNotice(null);
            }}
            className={`min-h-12 rounded-lg border-2 px-3 text-base font-semibold ${
              tab === value ? "border-green-900 bg-green-900 text-white" : "border-neutral-700 bg-white text-neutral-950"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {state.phase === "loading" ? (
        <ListSkeleton label="Carregando a agenda…" />
      ) : tab === "events" ? (
        <div className="flex flex-col gap-4">
          <FixedUnitCard info={FIXED_UNIT} onSchedule={() => setTarget({ kind: "fixed_unit", name: FIXED_UNIT.name, openingHours: FIXED_UNIT.openingHours })} />

          <h2 className="pt-2 text-xl font-bold text-neutral-950">Recebimentos itinerantes (RIs)</h2>
          <label className="flex flex-col gap-1 text-base font-semibold text-neutral-950">
            Município
            <select
              value={municipality ?? ALL}
              onChange={(event) => setChosenMunicipality(event.target.value === ALL ? null : event.target.value)}
              className="min-h-12 w-full rounded-lg border-2 border-neutral-700 bg-white px-3 text-lg text-neutral-950 focus:border-green-800 focus:outline-none focus:ring-2 focus:ring-green-800/40"
            >
              <option value={ALL}>Todos os municípios</option>
              {options.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>

          {visibleEvents.length === 0 ? (
            <p className="rounded-lg border-2 border-dashed border-neutral-400 p-4 text-lg text-neutral-800">
              {state.events.length === 0
                ? "Nenhum recebimento itinerante marcado por enquanto. Você pode agendar na Unidade Fixa."
                : "Nenhum recebimento neste município. Veja os outros municípios ou a Unidade Fixa."}
            </p>
          ) : (
            <RevealList className="flex flex-col gap-3">
              {visibleEvents.map((event) => (
                <RevealItem key={event.id}>
                  <ReceivingEventCard
                    event={event}
                    alreadyScheduled={scheduledEventIds.has(event.id)}
                    onSchedule={() => {
                      setNotice(null);
                      setTarget({ kind: "event", event });
                    }}
                  />
                </RevealItem>
              ))}
            </RevealList>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {upcoming.length === 0 ? (
            <p className="rounded-lg border-2 border-dashed border-neutral-400 p-4 text-lg text-neutral-800">
              Nenhuma entrega agendada. Escolha um recebimento na aba “Recebimentos”.
            </p>
          ) : (
            <RevealList className="flex flex-col gap-3">
              {upcoming.map((appointment) => (
                <RevealItem key={appointment.id}>
                  <AppointmentCard
                    appointment={appointment}
                    today={state.today}
                    fixedUnitName={FIXED_UNIT.name}
                    onCancel={(item) => void confirmCancel(item)}
                  />
                </RevealItem>
              ))}
            </RevealList>
          )}

          {history.length > 0 && (
            <details className="surface-card p-4">
              <summary className="min-h-12 cursor-pointer content-center text-base font-semibold text-neutral-950">
                Histórico ({history.length})
              </summary>
              <RevealList className="mt-3 flex flex-col gap-3">
                {history.map((appointment) => (
                  <RevealItem key={appointment.id}>
                    <AppointmentCard
                      appointment={appointment}
                      today={state.today}
                      fixedUnitName={FIXED_UNIT.name}
                      onCancel={(item) => void confirmCancel(item)}
                    />
                  </RevealItem>
                ))}
              </RevealList>
            </details>
          )}
        </div>
      )}
      {dialog}
    </div>
  );
}
