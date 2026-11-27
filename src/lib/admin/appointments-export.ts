import { totalVolume } from "@/domain/appointments";
import { formatCpfCnpj } from "@/domain/cpf-cnpj";
import { groupTotals } from "@/domain/receiving-groups";
import { currentReceipt, lastCancelledReceipt, type AdminAppointment } from "./admin-types";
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
 * Previsão (Categorias do Agendamento) e recebido (Grupos de Recebimento do
 * Comprovante) lado a lado: não se comparam categoria a categoria (ADR 0001).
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
  { header: "Previsto: Laváveis", width: 18 },
  { header: "Previsto: Não Laváveis", width: 21 },
  { header: "Previsto: Tampas e Secundárias", width: 28 },
  { header: "Previsto: Total", width: 15 },
  { header: "Check-in em (Bahia)", width: 19 },
  { header: "Observações", width: 40 },
  { header: "CPF/CNPJ", width: 20 },
  { header: "Nº do Comprovante", width: 20 },
  { header: "Situação do Comprovante", width: 22 },
  { header: "Recebido: Laváveis não contaminadas (un)", width: 22 },
  { header: "Recebido: Laváveis não contaminadas (kg)", width: 22 },
  { header: "Recebido: Laváveis contaminadas (un)", width: 22 },
  { header: "Recebido: Laváveis contaminadas (kg)", width: 22 },
  { header: "Recebido: Não laváveis contaminadas (kg)", width: 22 },
  { header: "Recebido por", width: 24 },
  { header: "Devolvido por (Portador)", width: 26 },
  { header: "Documento do Portador", width: 20 },
  { header: "Observações do Check-in", width: 40 },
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
    ...receiptCells(appointment),
  ];
}

/** Colunas do Comprovante: o válido; senão o último cancelado (sem somar o recebido); senão vazias. */
function receiptCells(appointment: AdminAppointment): XlsxCell[] {
  const cpfCnpj = appointment.producer?.cpf_cnpj ? formatCpfCnpj(appointment.producer.cpf_cnpj) : "";
  const valid = currentReceipt(appointment);
  const receipt = valid ?? lastCancelledReceipt(appointment);
  if (!receipt) return [cpfCnpj, "", "", null, null, null, null, null, "", "", "", ""];
  const totals = valid ? groupTotals(valid.items) : null;
  return [
    cpfCnpj,
    receipt.receipt_number,
    valid ? "Válido" : "Cancelado",
    totals?.lavavel_nao_contaminada.units ?? null,
    totals?.lavavel_nao_contaminada.kg ?? null,
    totals?.lavavel_contaminada.units ?? null,
    totals?.lavavel_contaminada.kg ?? null,
    totals?.nao_lavavel_contaminada.kg ?? null,
    receipt.issued_by_name,
    receipt.carrier_name ?? "",
    receipt.carrier_document ?? "",
    receipt.notes ?? "",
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
