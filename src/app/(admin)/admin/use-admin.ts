"use client";

import { useCallback, useEffect, useState } from "react";
import type { StaffRole } from "@/domain/types";
import { createSupabaseAdminRepository } from "@/lib/admin/admin-repository";
import { AdminService } from "@/lib/admin/admin-service";
import type { AdminAppointment, AdminEvent } from "@/lib/admin/admin-types";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export type AdminPhase = "loading" | "ready" | "unavailable";

export interface AdminState {
  phase: AdminPhase;
  today: string;
  events: AdminEvent[];
  appointments: AdminAppointment[];
  refreshing: boolean;
  /** Falha da última atualização (dados na tela podem estar desatualizados). */
  error: string | null;
}

const INITIAL: AdminState = { phase: "loading", today: "", events: [], appointments: [], refreshing: false, error: null };

/**
 * Estado do painel: só em memória (nada no IndexedDB — dados de terceiros).
 * Sem internet, mantém o que já está na tela e bloqueia as ações.
 */
export function useAdmin(role: StaffRole) {
  const [state, setState] = useState<AdminState>(INITIAL);
  const [service, setService] = useState<AdminService | null>(null);

  const load = useCallback(async (target: AdminService) => {
    setState((current) => ({ ...current, refreshing: true }));
    const result = await target.load();
    setState((current) =>
      result.ok
        ? { ...current, phase: "ready", today: target.today(), ...result.data, refreshing: false, error: null }
        : { ...current, phase: "ready", today: target.today(), refreshing: false, error: result.message },
    );
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      let created: AdminService;
      try {
        created = new AdminService(createSupabaseAdminRepository(createSupabaseBrowserClient()), { role });
      } catch {
        if (!cancelled) setState((current) => ({ ...current, phase: "unavailable" }));
        return;
      }
      if (cancelled) return;
      setService(created);
      await load(created);
    }

    void init();
    return () => {
      cancelled = true;
    };
  }, [load, role]);

  // Painel aberto depois da meia-noite: "Só hoje", "Próximos ativos" e o mínimo da data seguem o dia certo.
  useEffect(() => {
    if (!service) return;
    const timer = setInterval(() => {
      const today = service.today();
      setState((current) => (current.today && current.today !== today ? { ...current, today } : current));
    }, 60_000);
    return () => clearInterval(timer);
  }, [service]);

  const refresh = useCallback(async () => {
    if (service) await load(service);
  }, [service, load]);

  /** Troca um agendamento na lista pelo que o servidor devolveu. */
  const applyAppointment = useCallback((appointment: AdminAppointment) => {
    setState((current) => ({
      ...current,
      appointments: current.appointments.map((item) => (item.id === appointment.id ? appointment : item)),
    }));
  }, []);

  return { state, service, refresh, applyAppointment };
}
