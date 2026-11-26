import { totalVolume } from "@/domain/appointments";
import { formatIsoDateBR } from "@/lib/nfe/deadline-view";
import type { AdminAppointment } from "./admin-types";
import {
  ADMIN_STATUS_LABEL,
  appointmentVolumes,
  destinationOf,
  formatBahiaDateTime,
  formatPhoneBR,
  municipalityDisplay,
} from "./admin-view";

/**
 * CSV para o Excel em Windows pt-BR: BOM UTF-8 (acentos certos), `;` como
 * separador (vírgula é decimal no pt-BR) e `\r\n` no fim de cada linha.
 */
export const CSV_BOM = "\uFEFF";
export const CSV_SEPARATOR = ";";
export const CSV_LINE_END = "\r\n";

export type CsvCell = string | number | null | undefined;

/**
 * Bloqueia *CSV formula injection*: texto que o Excel interpretaria como
 * fórmula (`=`, `+`, `-`, `@` no início, mesmo após espaços, ou `\t`/`\r`
 * iniciais) ganha um apóstrofo na frente. Números não passam por aqui.
 */
export function neutralizeFormula(text: string): string {
  if (/^[\t\r]/.test(text) || /^\s*[=+\-@]/.test(text)) return `'${text}`;
  return text;
}

/** Escapa uma célula (RFC 4180 com `;`): aspas quando há `;`, `"`, `\r` ou `\n`; `"` vira `""`. */
export function csvCell(value: CsvCell): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  const text = neutralizeFormula(value);
  return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Monta o arquivo inteiro: BOM + linhas separadas por `\r\n` (com `\r\n` final). */
export function toCsv(rows: readonly (readonly CsvCell[])[]): string {
  return CSV_BOM + rows.map((row) => row.map(csvCell).join(CSV_SEPARATOR) + CSV_LINE_END).join("");
}

export const APPOINTMENT_CSV_HEADERS = [
  "Data Agendada",
  "Status",
  "Tipo de Destino",
  "Município do Destino",
  "Local de Recebimento",
  "Produtor",
  "Município do Produtor",
  "Propriedade",
  "Telefone",
  "Laváveis",
  "Não Laváveis",
  "Tampas e Secundárias",
  "Volume Total",
  "Check-in em (Bahia)",
  "Observações",
] as const;

export function appointmentCsvRow(appointment: AdminAppointment): CsvCell[] {
  const destination = destinationOf(appointment);
  const volumes = appointmentVolumes(appointment);
  return [
    formatIsoDateBR(appointment.scheduled_date),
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
    formatBahiaDateTime(appointment.checked_in_at) ?? "",
    appointment.notes ?? "",
  ];
}

export function buildAppointmentsCsv(appointments: readonly AdminAppointment[]): string {
  return toCsv([[...APPOINTMENT_CSV_HEADERS], ...appointments.map(appointmentCsvRow)]);
}

/** `arisba-agendamentos-2026-11-26.csv` (data de hoje na Bahia). */
export function appointmentsCsvFilename(today: string): string {
  return `arisba-agendamentos-${today}.csv`;
}
