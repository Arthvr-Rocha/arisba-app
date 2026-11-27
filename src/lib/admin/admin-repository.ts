import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, TablesInsert, TablesUpdate } from "@/lib/database.types";
import { classifyRemoteError, type RemoteFailureKind, type RemoteResult } from "@/lib/offline/nfe-repository";
import type { ReceivedLine } from "@/domain/receiving-groups";
import type { AdminAppointment, AdminEvent, AppointmentStatus } from "./admin-types";

/** Campos de RI que o painel escreve (`created_by` fica no default `auth.uid()` do banco). */
export type ReceivingEventPayload = Pick<
  TablesInsert<"receiving_events">,
  "municipality" | "location_name" | "address" | "event_date" | "start_time" | "end_time" | "notes"
>;

export type ReceivingEventPatch = Partial<ReceivingEventPayload> & Pick<TablesUpdate<"receiving_events">, "is_active">;

/**
 * Campos de agendamento que o painel muda por UPDATE: só cancelar (Gestor).
 * Check-in e desfazer vão pelas RPCs (emitem/cancelam o Comprovante); a
 * previsão (`vol_*`) nunca é sobrescrita.
 */
export type AppointmentAdminPatch = Pick<TablesUpdate<"appointments">, "status">;

export interface CheckInPayload {
  lines: ReceivedLine[];
  carrierName: string | null;
  carrierDocument: string | null;
  notes: string | null;
  receivedSignature: string;
  deliveredSignature: string;
}

/** Resposta da RPC `check_in_appointment`. `invalid` = o servidor recusou as linhas (22023), com a mensagem dele. */
export type CheckInRpcResult =
  | { ok: true; receiptNumber: string }
  | { ok: false; reason: "already_checked_in"; checkedInByName: string; checkedInAt: string | null }
  | { ok: false; reason: "not_scheduled" | "not_found" }
  | { ok: false; reason: "invalid"; message: string };

/** Resposta da RPC `undo_check_in`. */
export type UndoCheckInRpcResult =
  | { ok: true; cancelledReceiptNumber: string | null }
  | { ok: false; reason: "not_checked_in" | "not_found" };

/** Contrato do servidor para o painel (mockável nos testes). RLS: `is_arisba_staff()`; RIs só `is_arisba_admin()`. */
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
  /** Check-in pela RPC: emite o Comprovante e marca o Agendamento (atômico). */
  checkIn(appointmentId: string, payload: CheckInPayload): Promise<RemoteResult<CheckInRpcResult>>;
  /** Desfaz pela RPC: cancela o Comprovante válido e volta o Agendamento. */
  undoCheckIn(appointmentId: string): Promise<RemoteResult<UndoCheckInRpcResult>>;
  /** Relê um Agendamento (com Produtor, RI e Comprovantes) depois de uma RPC. */
  getAppointment(appointmentId: string): Promise<RemoteResult<AdminAppointment | null>>;
}

/** Linhas por página (o PostgREST do Supabase devolve no máximo 1000 por chamada). */
export const ADMIN_PAGE_SIZE = 1000;

/**
 * `appointments` tem DUAS FKs para `profiles` (`user_id` e `checked_in_by`):
 * o embed precisa nomear a FK, senão o PostgREST responde `PGRST201`.
 * `profiles` não tem e-mail.
 */
export const ADMIN_APPOINTMENT_SELECT =
  "*, producer:profiles!appointments_user_id_fkey(id, name, municipality, property_name, phone, cpf_cnpj), " +
  "event:receiving_events!appointments_receiving_event_id_fkey(id, municipality, location_name, address, event_date, start_time, end_time, is_active), " +
  "receipts:return_receipts!return_receipts_appointment_id_fkey(id, receipt_number, status, issued_at, issued_by_name, items, carrier_name, carrier_document, notes, cancelled_at, cancelled_by_name, received_signature, delivered_signature)";

type RpcJson = Record<string, unknown> | null;

/** Lê a resposta jsonb da RPC de Check-in. */
export function parseCheckInRpc(value: unknown): CheckInRpcResult {
  const json = (value ?? null) as RpcJson;
  if (json?.ok === true) {
    const receipt = (json.receipt ?? {}) as Record<string, unknown>;
    return { ok: true, receiptNumber: String(receipt.receipt_number ?? "") };
  }
  if (json?.reason === "already_checked_in") {
    return {
      ok: false,
      reason: "already_checked_in",
      checkedInByName: String(json.checked_in_by_name ?? "outro aparelho"),
      checkedInAt: typeof json.checked_in_at === "string" ? json.checked_in_at : null,
    };
  }
  return { ok: false, reason: json?.reason === "not_found" ? "not_found" : "not_scheduled" };
}

/** Lê a resposta jsonb da RPC de desfazer. */
export function parseUndoRpc(value: unknown): UndoCheckInRpcResult {
  const json = (value ?? null) as RpcJson;
  if (json?.ok === true) {
    const number = json.cancelled_receipt_number;
    return { ok: true, cancelledReceiptNumber: typeof number === "string" ? number : null };
  }
  return { ok: false, reason: json?.reason === "not_found" ? "not_found" : "not_checked_in" };
}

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

    async checkIn(appointmentId, payload) {
      try {
        const { data, error } = await supabase.rpc("check_in_appointment", {
          p_appointment_id: appointmentId,
          p_items: payload.lines,
          p_received_signature: payload.receivedSignature,
          p_delivered_signature: payload.deliveredSignature,
          p_carrier_name: payload.carrierName,
          p_carrier_document: payload.carrierDocument,
          p_notes: payload.notes,
        });
        if (error) {
          // 22023: o servidor recusou as linhas/Portador; a mensagem dele é para o Operador.
          if ((error as { code?: string }).code === "22023") {
            return { ok: true, data: { ok: false, reason: "invalid", message: error.message } };
          }
          return failure(error);
        }
        return { ok: true, data: parseCheckInRpc(data) };
      } catch (error) {
        return failure(error);
      }
    },

    async undoCheckIn(appointmentId) {
      try {
        const { data, error } = await supabase.rpc("undo_check_in", { p_appointment_id: appointmentId });
        if (error) return failure(error);
        return { ok: true, data: parseUndoRpc(data) };
      } catch (error) {
        return failure(error);
      }
    },

    async getAppointment(appointmentId) {
      try {
        const { data, error } = await supabase
          .from("appointments")
          .select(ADMIN_APPOINTMENT_SELECT)
          .eq("id", appointmentId)
          .maybeSingle();
        if (error) return failure(error);
        return { ok: true, data: (data as unknown as AdminAppointment | null) ?? null };
      } catch (error) {
        return failure(error);
      }
    },
  };
}
