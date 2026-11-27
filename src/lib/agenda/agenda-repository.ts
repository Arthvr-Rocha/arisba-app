import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Tables, TablesInsert } from "@/lib/database.types";
import type { AppointmentEventSnapshot, LocalAppointment } from "@/lib/offline/db";
import { classifyRemoteError, type RemoteFailureKind, type RemoteResult } from "@/lib/offline/nfe-repository";

export type AppointmentInsertPayload = Pick<
  TablesInsert<"appointments">,
  | "id"
  | "user_id"
  | "destination_type"
  | "receiving_event_id"
  | "scheduled_date"
  | "vol_lavaveis"
  | "vol_nao_lavaveis"
  | "vol_tampas_secundarias"
  | "notes"
>;

/** Contrato do servidor para a agenda (mockável nos testes). */
export interface AgendaRemoteRepository {
  listUpcomingEvents(fromDate: string): Promise<RemoteResult<Tables<"receiving_events">[]>>;
  listMyAppointments(userId: string): Promise<RemoteResult<LocalAppointment[]>>;
  insertAppointment(payload: AppointmentInsertPayload): Promise<RemoteResult<LocalAppointment>>;
  /** `null` quando nenhuma linha mudou (já cancelado/entregue ou bloqueado pelo RLS). */
  cancelAppointment(id: string): Promise<RemoteResult<LocalAppointment | null>>;
  /** Município e se o perfil já tem CPF/CNPJ (o número não precisa vir para a agenda). */
  getMyProfile(userId: string): Promise<RemoteResult<AgendaProfile>>;
  /** Grava o CPF/CNPJ (só dígitos) no próprio perfil. `false` = nenhuma linha mudou (RLS/sessão). */
  saveMyCpfCnpj(userId: string, digits: string): Promise<RemoteResult<boolean>>;
}

export interface AgendaProfile {
  municipality: string | null;
  hasCpfCnpj: boolean;
}

const EVENT_COLUMNS = "municipality, location_name, address, event_date, start_time, end_time";
const APPOINTMENT_SELECT = `*, receiving_events(${EVENT_COLUMNS})`;

type AppointmentRowWithEvent = Tables<"appointments"> & {
  receiving_events: AppointmentEventSnapshot | null;
};

function toLocal(row: AppointmentRowWithEvent): LocalAppointment {
  const { receiving_events: event, ...appointment } = row;
  return { ...appointment, event: event ?? null };
}

function failure(error: unknown): { ok: false; kind: RemoteFailureKind; message: string } {
  const message = (error as { message?: string } | null)?.message ?? "Erro desconhecido";
  return { ok: false, kind: classifyRemoteError(error), message };
}

/** Adaptador real do Supabase. RLS: RIs ativos para todos; agendamentos só do dono. */
export function createSupabaseAgendaRepository(supabase: SupabaseClient<Database>): AgendaRemoteRepository {
  return {
    async listUpcomingEvents(fromDate) {
      try {
        const { data, error } = await supabase
          .from("receiving_events")
          .select("*")
          .eq("is_active", true)
          .gte("event_date", fromDate)
          .order("event_date", { ascending: true })
          .order("start_time", { ascending: true });
        return error ? failure(error) : { ok: true, data: data ?? [] };
      } catch (error) {
        return failure(error);
      }
    },

    async listMyAppointments(userId) {
      try {
        const { data, error } = await supabase
          .from("appointments")
          .select(APPOINTMENT_SELECT)
          .eq("user_id", userId)
          .order("scheduled_date", { ascending: true });
        if (error) return failure(error);
        return { ok: true, data: ((data ?? []) as AppointmentRowWithEvent[]).map(toLocal) };
      } catch (error) {
        return failure(error);
      }
    },

    async insertAppointment(payload) {
      try {
        const { data, error } = await supabase.from("appointments").insert(payload).select(APPOINTMENT_SELECT).single();
        if (error) return failure(error);
        return { ok: true, data: toLocal(data as AppointmentRowWithEvent) };
      } catch (error) {
        return failure(error);
      }
    },

    async cancelAppointment(id) {
      try {
        const { data, error } = await supabase
          .from("appointments")
          .update({ status: "cancelled" })
          .eq("id", id)
          .eq("status", "scheduled")
          .select(APPOINTMENT_SELECT);
        if (error) return failure(error);
        const row = (data as AppointmentRowWithEvent[] | null)?.[0];
        return { ok: true, data: row ? toLocal(row) : null };
      } catch (error) {
        return failure(error);
      }
    },

    async getMyProfile(userId) {
      try {
        const { data, error } = await supabase
          .from("profiles")
          .select("municipality, cpf_cnpj")
          .eq("id", userId)
          .maybeSingle();
        if (error) return failure(error);
        const municipality = data?.municipality?.trim();
        return { ok: true, data: { municipality: municipality ? municipality : null, hasCpfCnpj: Boolean(data?.cpf_cnpj) } };
      } catch (error) {
        return failure(error);
      }
    },

    async saveMyCpfCnpj(userId, digits) {
      try {
        const { data, error } = await supabase.from("profiles").update({ cpf_cnpj: digits }).eq("id", userId).select("id");
        if (error) return failure(error);
        return { ok: true, data: (data ?? []).length > 0 };
      } catch (error) {
        return failure(error);
      }
    },
  };
}
