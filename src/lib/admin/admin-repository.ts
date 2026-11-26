import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, TablesInsert, TablesUpdate } from "@/lib/database.types";
import { classifyRemoteError, type RemoteFailureKind, type RemoteResult } from "@/lib/offline/nfe-repository";
import type { AdminAppointment, AdminEvent, AppointmentStatus } from "./admin-types";

/** Campos de RI que o painel escreve (`created_by` fica no default `auth.uid()` do banco). */
export type ReceivingEventPayload = Pick<
  TablesInsert<"receiving_events">,
  "municipality" | "location_name" | "address" | "event_date" | "start_time" | "end_time" | "notes"
>;

export type ReceivingEventPatch = Partial<ReceivingEventPayload> & Pick<TablesUpdate<"receiving_events">, "is_active">;

/**
 * Campos de agendamento que o operador pode mudar. Nunca `user_id` (o trigger
 * `guard_appointment_update` recusa) nem `checked_in_at`/`checked_in_by`
 * (carimbados pelo trigger ao entrar/sair de `checked_in`).
 */
export type AppointmentAdminPatch = Pick<
  TablesUpdate<"appointments">,
  "status" | "vol_lavaveis" | "vol_nao_lavaveis" | "vol_tampas_secundarias" | "notes"
>;

/** Contrato do servidor para o painel (mockável nos testes). RLS: `is_arisba_admin()`. */
export interface AdminRemoteRepository {
  listEvents(): Promise<RemoteResult<AdminEvent[]>>;
  listAppointments(): Promise<RemoteResult<AdminAppointment[]>>;
  insertEvent(payload: ReceivingEventPayload): Promise<RemoteResult<AdminEvent>>;
  /** `null` quando nenhuma linha mudou (RI inexistente ou bloqueado pelo RLS). */
  updateEvent(id: string, patch: ReceivingEventPatch): Promise<RemoteResult<AdminEvent | null>>;
  /**
   * Atualiza só se o status atual ainda for `expectedStatus` (evita sobrescrever
   * mudança feita por outro operador). `null` quando nenhuma linha mudou.
   */
  updateAppointment(
    id: string,
    expectedStatus: AppointmentStatus,
    patch: AppointmentAdminPatch,
  ): Promise<RemoteResult<AdminAppointment | null>>;
}

/** Linhas por página (o PostgREST do Supabase devolve no máximo 1000 por chamada). */
export const ADMIN_PAGE_SIZE = 1000;

/**
 * `appointments` tem DUAS FKs para `profiles` (`user_id` e `checked_in_by`):
 * o embed precisa nomear a FK, senão o PostgREST responde `PGRST201`.
 * `profiles` não tem e-mail.
 */
export const ADMIN_APPOINTMENT_SELECT =
  "*, producer:profiles!appointments_user_id_fkey(id, name, municipality, property_name, phone), " +
  "event:receiving_events!appointments_receiving_event_id_fkey(id, municipality, location_name, address, event_date, start_time, end_time, is_active)";

function failure(error: unknown): { ok: false; kind: RemoteFailureKind; message: string } {
  const message = (error as { message?: string } | null)?.message ?? "Erro desconhecido";
  return { ok: false, kind: classifyRemoteError(error), message };
}

type PageResult<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

/**
 * Lê todas as páginas (`range`) até vir uma página **vazia**. Parar na página
 * incompleta cortaria a lista se o projeto tiver `max_rows` menor que a página
 * (o servidor devolve menos linhas que o pedido mesmo havendo mais).
 */
async function fetchAllPages<T>(page: (from: number, to: number) => PageResult<T>): Promise<RemoteResult<T[]>> {
  const rows: T[] = [];
  for (let from = 0; ; ) {
    const { data, error } = await page(from, from + ADMIN_PAGE_SIZE - 1);
    if (error) return failure(error);
    const chunk = data ?? [];
    if (chunk.length === 0) return { ok: true, data: rows };
    rows.push(...chunk);
    from += chunk.length;
  }
}

/** Adaptador real do Supabase (cliente do navegador com a sessão do operador). */
export function createSupabaseAdminRepository(supabase: SupabaseClient<Database>): AdminRemoteRepository {
  return {
    async listEvents() {
      try {
        return await fetchAllPages<AdminEvent>((from, to) =>
          supabase
            .from("receiving_events")
            .select("*")
            .order("event_date", { ascending: true })
            .order("start_time", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to),
        );
      } catch (error) {
        return failure(error);
      }
    },

    async listAppointments() {
      try {
        return await fetchAllPages<AdminAppointment>(
          (from, to) =>
            supabase
              .from("appointments")
              .select(ADMIN_APPOINTMENT_SELECT)
              .order("scheduled_date", { ascending: true })
              .order("id", { ascending: true })
              .range(from, to) as unknown as PageResult<AdminAppointment>,
        );
      } catch (error) {
        return failure(error);
      }
    },

    async insertEvent(payload) {
      try {
        const { data, error } = await supabase.from("receiving_events").insert(payload).select("*").single();
        return error ? failure(error) : { ok: true, data };
      } catch (error) {
        return failure(error);
      }
    },

    async updateEvent(id, patch) {
      try {
        const { data, error } = await supabase.from("receiving_events").update(patch).eq("id", id).select("*");
        if (error) return failure(error);
        return { ok: true, data: data?.[0] ?? null };
      } catch (error) {
        return failure(error);
      }
    },

    async updateAppointment(id, expectedStatus, patch) {
      try {
        const { data, error } = await supabase
          .from("appointments")
          .update(patch)
          .eq("id", id)
          .eq("status", expectedStatus)
          .select(ADMIN_APPOINTMENT_SELECT);
        if (error) return failure(error);
        const row = (data as unknown as AdminAppointment[] | null)?.[0];
        return { ok: true, data: row ?? null };
      } catch (error) {
        return failure(error);
      }
    },
  };
}
