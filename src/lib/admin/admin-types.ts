import type { Tables } from "@/lib/database.types";

/** Tipos do painel ARISBA (`/admin`). Só online: nada disto vai para o IndexedDB. */

export type AdminEvent = Tables<"receiving_events">;
export type AppointmentStatus = Tables<"appointments">["status"];

/** Dados do produtor exibidos ao operador (`profiles` não tem e-mail). */
export type AdminProducer = Pick<Tables<"profiles">, "id" | "name" | "municipality" | "property_name" | "phone">;

/** Recorte do RI vinculado ao agendamento. */
export type AdminEventSnapshot = Pick<
  AdminEvent,
  "id" | "municipality" | "location_name" | "address" | "event_date" | "start_time" | "end_time" | "is_active"
>;

export type AdminAppointment = Tables<"appointments"> & {
  producer: AdminProducer | null;
  event: AdminEventSnapshot | null;
};
