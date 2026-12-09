"use client";

import { useState, type KeyboardEvent } from "react";
import type { StaffRole } from "@/domain/types";
import { useOnlineStatus } from "@/lib/offline/use-online-status";
import { Notice, secondaryButton } from "./admin-ui";
import { AppointmentsPanel } from "./appointments-panel";
import { EventsPanel } from "./events-panel";
import { ReceiptsPanel } from "./receipts-panel";
import { useAdmin } from "./use-admin";

type Tab = "appointments" | "receipts" | "events";

const TABS: { key: Tab; label: string }[] = [
  { key: "appointments", label: "Agendamentos e check-in" },
  { key: "receipts", label: "Comprovantes" },
  { key: "events", label: "Recebimentos (RIs)" },
];

/**
 * Painel operacional da ARISBA. Só online: os dados (inclusive de produtores)
 * ficam apenas em memória, nunca no IndexedDB nem no cache do Service Worker.
 */
export function AdminDashboard({ role, staffName }: { role: StaffRole; staffName: string }) {
  const online = useOnlineStatus();
  const { state, service, refresh, applyAppointment } = useAdmin(role);
  const [tab, setTab] = useState<Tab>("appointments");

  /** Padrão ARIA de abas: setas, Home e End trocam de aba e levam o foco junto. */
  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const index = TABS.findIndex((item) => item.key === tab);
    const next =
      event.key === "ArrowRight" ? (index + 1) % TABS.length
      : event.key === "ArrowLeft" ? (index - 1 + TABS.length) % TABS.length
      : event.key === "Home" ? 0
      : event.key === "End" ? TABS.length - 1
      : null;
    const target = next === null ? undefined : TABS[next];
    if (!target) return;
    event.preventDefault();
    setTab(target.key);
    document.getElementById(`aba-${target.key}`)?.focus();
  }

  if (state.phase === "unavailable") {
    return <Notice tone="error">Painel indisponível: configuração do Supabase ausente neste ambiente.</Notice>;
  }

  return (
    <div className="flex flex-col gap-5">
      {!online && (
        <Notice tone="info">
          <strong>Sem internet.</strong> O painel ARISBA funciona só online: as ações ficam bloqueadas e a lista pode estar
          desatualizada até a conexão voltar.
        </Notice>
      )}
      {state.error && <Notice tone="error">{state.error}</Notice>}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div role="tablist" aria-label="Seções do painel" className="flex flex-wrap gap-2">
          {TABS.map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              id={`aba-${item.key}`}
              aria-selected={tab === item.key}
              aria-controls={`painel-${item.key}`}
              tabIndex={tab === item.key ? 0 : -1}
              onClick={() => setTab(item.key)}
              onKeyDown={handleTabKeyDown}
              className={`min-h-12 rounded-lg border-2 px-4 text-base font-semibold focus:outline-none focus:ring-4 focus:ring-green-800/30 ${
                tab === item.key
                  ? "border-green-800 bg-green-800 text-white"
                  : "border-neutral-800 bg-white text-neutral-950 hover:bg-neutral-100"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={!online || state.refreshing || !service}
          className={secondaryButton}
        >
          {state.refreshing ? "Atualizando…" : "Atualizar dados"}
        </button>
      </div>

      {state.phase === "loading" || !service ? (
        <p role="status" className="text-base text-neutral-800">
          Carregando dados da ARISBA…
        </p>
      ) : (
        <>
          {/* Os painéis ficam montados (só um visível): filtros e visão escolhidos não se perdem ao trocar de aba. */}
          <div role="tabpanel" id="painel-appointments" aria-labelledby="aba-appointments" hidden={tab !== "appointments"}>
            <AppointmentsPanel
              staffName={staffName}
              service={service}
              events={state.events}
              appointments={state.appointments}
              today={state.today}
              online={online}
              onAppointmentChanged={applyAppointment}
            />
          </div>
          <div role="tabpanel" id="painel-receipts" aria-labelledby="aba-receipts" hidden={tab !== "receipts"}>
            <ReceiptsPanel appointments={state.appointments} today={state.today} />
          </div>
          <div role="tabpanel" id="painel-events" aria-labelledby="aba-events" hidden={tab !== "events"}>
            <EventsPanel
              service={service}
              events={state.events}
              appointments={state.appointments}
              today={state.today}
              online={online}
              onChanged={refresh}
            />
          </div>
        </>
      )}
    </div>
  );
}
