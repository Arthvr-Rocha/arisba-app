"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CreateAppointmentInput } from "@/domain/schemas";
import { createSupabaseAgendaRepository } from "@/lib/agenda/agenda-repository";
import { AgendaService, type AgendaActionResult, type CpfCnpjInput } from "@/lib/agenda/agenda-service";
import type { Tables } from "@/lib/database.types";
import type { LocalAppointment } from "@/lib/offline/db";
import { resolveOfflineUserId } from "@/lib/offline/session-user";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export type AgendaPhase = "loading" | "ready" | "signed_out" | "unavailable";

export interface AgendaState {
  phase: AgendaPhase;
  today: string;
  events: Tables<"receiving_events">[];
  appointments: LocalAppointment[];
  preferredMunicipality: string | null;
  /** Perfil ainda sem CPF/CNPJ: o formulário de agendamento pede o campo. */
  needsCpfCnpj: boolean;
  refreshing: boolean;
  /** Última atualização não alcançou o servidor: mostrando dados salvos. */
  showingCached: boolean;
}

/** Estado e ações da agenda: lê do IndexedDB e atualiza do Supabase quando há rede. */
export function useAgenda() {
  const [state, setState] = useState<AgendaState>({
    phase: "loading",
    today: "",
    events: [],
    appointments: [],
    preferredMunicipality: null,
    needsCpfCnpj: false,
    refreshing: false,
    showingCached: false,
  });
  const contextRef = useRef<{ service: AgendaService; userId: string } | null>(null);

  const reload = useCallback(async () => {
    const context = contextRef.current;
    if (!context) return;
    const [events, appointments, preferredMunicipality, needsCpfCnpj] = await Promise.all([
      context.service.listUpcomingEvents(),
      context.service.listMyAppointments(context.userId),
      context.service.preferredMunicipality(),
      context.service.needsCpfCnpj(),
    ]);
    setState((current) => ({
      ...current,
      phase: "ready",
      today: context.service.today(),
      events,
      appointments,
      preferredMunicipality,
      needsCpfCnpj,
    }));
  }, []);

  const refresh = useCallback(async () => {
    const context = contextRef.current;
    if (!context) return;
    if (!navigator.onLine) {
      setState((current) => ({ ...current, showingCached: true }));
      return;
    }
    setState((current) => ({ ...current, refreshing: true }));
    try {
      const report = await context.service.refresh(context.userId);
      setState((current) => ({ ...current, showingCached: !report.ok }));
    } finally {
      setState((current) => ({ ...current, refreshing: false }));
      await reload();
    }
  }, [reload]);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      let supabase: ReturnType<typeof createSupabaseBrowserClient>;
      try {
        supabase = createSupabaseBrowserClient();
      } catch {
        setState((current) => ({ ...current, phase: "unavailable" }));
        return;
      }
      const userId = await resolveOfflineUserId(async () => {
        const { data } = await supabase.auth.getSession();
        return data.session?.user.id ?? null;
      });
      if (cancelled) return;
      if (!userId) {
        setState((current) => ({ ...current, phase: "signed_out" }));
        return;
      }
      contextRef.current = { service: new AgendaService(createSupabaseAgendaRepository(supabase)), userId };
      await reload();
      if (!cancelled) await refresh();
    }

    init().catch(() => {
      if (!cancelled) setState((current) => ({ ...current, phase: "unavailable" }));
    });

    const onOnline = () => void refresh();
    window.addEventListener("online", onOnline);
    return () => {
      cancelled = true;
      window.removeEventListener("online", onOnline);
    };
  }, [reload, refresh]);

  const createAppointment = useCallback(
    async (input: CreateAppointmentInput, cpfCnpj?: CpfCnpjInput): Promise<AgendaActionResult<LocalAppointment>> => {
      const context = contextRef.current;
      if (!context) return { ok: false, message: "Entre novamente para agendar.", fieldErrors: {} };
      const result = await context.service.createAppointment(context.userId, input, cpfCnpj);
      await reload();
      return result;
    },
    [reload],
  );

  const cancelAppointment = useCallback(
    async (id: string): Promise<AgendaActionResult<LocalAppointment>> => {
      const context = contextRef.current;
      if (!context) return { ok: false, message: "Entre novamente para cancelar.", fieldErrors: {} };
      const result = await context.service.cancelAppointment(id);
      await reload();
      return result;
    },
    [reload],
  );

  return { state, refresh, createAppointment, cancelAppointment };
}
