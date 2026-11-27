import { totalVolume } from "@/domain/appointments";
import type { AdminAppointment } from "./admin-types";
import {
  ADMIN_STATUS_LABEL,
  appointmentVolumes,
  destinationOf,
  formatPhoneBR,
  municipalityDisplay,
} from "./admin-view";
import { buildXlsx, excelBahiaDateTimeSerial, excelDateSerial, type XlsxCell, type XlsxColumn } from "./xlsx";

/**
 * Planilha de Agendamentos do Gestor ARISBA (.xlsx): uma linha por Agendamento
 * filtrado, datas como data (ordenam e filtram certo), volumes como número.
 */
export const APPOINTMENT_EXPORT_COLUMNS = [
  { header: "Data Agendada", width: 14 },
  { header: "Status", width: 20 },
  { header: "Tipo de Destino", width: 16 },
  { header: "Município do Destino", width: 22 },
  { header: "Local de Recebimento", width: 32 },
  { header: "Produtor", width: 28 },
  { header: "Município do Produtor", width: 22 },
  { header: "Propriedade", width: 24 },
  { header: "Telefone", width: 17 },
  { header: "Laváveis", width: 11 },
  { header: "Não Laváveis", width: 14 },
  { header: "Tampas e Secundárias", width: 21 },
  { header: "Volume Total", width: 14 },
  { header: "Check-in em (Bahia)", width: 19 },
  { header: "Observações", width: 40 },
] as const satisfies readonly XlsxColumn[];

export function appointmentExportRow(appointment: AdminAppointment): XlsxCell[] {
  const destination = destinationOf(appointment);
  const volumes = appointmentVolumes(appointment);
  return [
    excelDateSerial(appointment.scheduled_date),
    ADMIN_STATUS_LABEL[appointment.status],
    destination.kind,
    municipalityDisplay(destination.municipality),
    destination.location,
    appointment.producer?.name ?? "",
    appointment.producer?.municipality ?? "",
    appointment.producer?.property_name ?? "",
    formatPhoneBR(appointment.producer?.phone ?? null) ?? "",
    volumes.lavaveis,
    volumes.nao_lavaveis,
    volumes.tampas_secundarias,
    totalVolume(volumes),
    excelBahiaDateTimeSerial(appointment.checked_in_at),
    appointment.notes ?? "",
  ];
}

export function buildAppointmentsXlsx(appointments: readonly AdminAppointment[]): Uint8Array<ArrayBuffer> {
  return buildXlsx({
    name: "Agendamentos",
    columns: APPOINTMENT_EXPORT_COLUMNS,
    rows: appointments.map(appointmentExportRow),
  });
}

/** `arisba-agendamentos-2026-11-26.xlsx` (data de hoje na Bahia). */
export function appointmentsExportFilename(today: string): string {
  return `arisba-agendamentos-${today}.xlsx`;
}
