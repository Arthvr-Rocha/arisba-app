import type { ReceivedLine } from "@/domain/receiving-groups";
import type { Tables } from "@/lib/database.types";

/** Tipos do painel ARISBA (`/admin`). Só online: nada disto vai para o IndexedDB. */

export type AdminEvent = Tables<"receiving_events">;
export type AppointmentStatus = Tables<"appointments">["status"];

/** Dados do produtor exibidos ao operador (`profiles` não tem e-mail). CPF/CNPJ para conferir no Check-in. */
export type AdminProducer = Pick<Tables<"profiles">, "id" | "name" | "municipality" | "property_name" | "phone" | "cpf_cnpj">;

/**
 * Comprovante de Devolução como o painel lê (via da ARISBA): a linha inteira,
 * para o painel abrir o mesmo documento do Produtor e salvar em PDF.
 */
export type AdminReceipt = Omit<Tables<"return_receipts">, "items"> & { items: ReceivedLine[] };

/** Recorte do RI vinculado ao agendamento. */
export type AdminEventSnapshot = Pick<
  AdminEvent,
  "id" | "municipality" | "location_name" | "address" | "event_date" | "start_time" | "end_time" | "is_active"
>;

export type AdminAppointment = Tables<"appointments"> & {
  producer: AdminProducer | null;
  event: AdminEventSnapshot | null;
  /** Comprovantes do Agendamento (no máximo 1 válido; cancelados ficam no histórico). */
  receipts: AdminReceipt[];
};

/** Comprovante válido atual, se houver. */
export function currentReceipt(appointment: Pick<AdminAppointment, "receipts">): AdminReceipt | null {
  return appointment.receipts.find((receipt) => receipt.status === "valid") ?? null;
}

/** Último Comprovante cancelado (o mais recente), se houver. */
export function lastCancelledReceipt(appointment: Pick<AdminAppointment, "receipts">): AdminReceipt | null {
  return (
    appointment.receipts
      .filter((receipt) => receipt.status === "cancelled")
      .sort((a, b) => (b.cancelled_at ?? "").localeCompare(a.cancelled_at ?? ""))[0] ?? null
  );
}
