import { formatIsoDateBR } from "@/lib/nfe/deadline-view";
import type { LocalAppointment } from "@/lib/offline/db";

/** Regras de exibição da carteira de comprovantes (puras, sem React). */

/** `340 KB`, `1,2 MB`. */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

export function fileKindLabel(mimeType: string): "Foto" | "PDF" {
  return mimeType === "application/pdf" ? "PDF" : "Foto";
}

/** Rótulo curto de um agendamento para vincular/exibir no comprovante. */
export function appointmentLabel(appointment: LocalAppointment, fixedUnitName: string): string {
  const date = formatIsoDateBR(appointment.scheduled_date);
  if (appointment.destination_type === "fixed_unit") return `${date} · ${fixedUnitName}`;
  const event = appointment.event;
  return event ? `${date} · ${event.location_name} (${event.municipality})` : `${date} · Recebimento itinerante`;
}

/** Agendamentos que fazem sentido vincular: não cancelados, do mais recente ao mais antigo. */
export function linkableAppointments(appointments: readonly LocalAppointment[]): LocalAppointment[] {
  return appointments
    .filter((appointment) => appointment.status !== "cancelled")
    .sort((a, b) => b.scheduled_date.localeCompare(a.scheduled_date));
}

/** Nome sugerido ao baixar o arquivo. */
export function receiptDownloadName(deliveredAt: string, mimeType: string): string {
  const extension = mimeType === "application/pdf" ? "pdf" : mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
  return `comprovante-devolucao-${deliveredAt}.${extension}`;
}
