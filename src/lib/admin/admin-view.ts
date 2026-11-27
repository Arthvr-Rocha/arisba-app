import { totalVolume } from "@/domain/appointments";
import { BAHIA_MUNICIPALITIES } from "@/domain/bahia-municipalities";
import { OFFICIAL_TIME_ZONE, type PackagingVolumes } from "@/domain/types";
import { formatTime, normalizeMunicipality } from "@/lib/agenda/agenda-view";
import { FIXED_UNIT } from "@/lib/agenda/fixed-unit";
import type { AdminAppointment, AdminEvent, AppointmentStatus } from "./admin-types";

/** Regras puras do painel ARISBA (filtros, totais, rótulos). Sem React. */

// ---------------------------------------------------------------------------
// Rótulos e formatação
// ---------------------------------------------------------------------------

export const ADMIN_STATUS_LABEL: Record<AppointmentStatus, string> = {
  scheduled: "Agendado",
  checked_in: "Entregue / Check-in",
  cancelled: "Cancelado",
};

/** Município da Unidade Fixa para exibição (ex.: "Ilhéus-BA"). */
export const FIXED_UNIT_MUNICIPALITY = FIXED_UNIT.municipality ?? "Ilhéus-BA";

/**
 * Chave de comparação de município: sem acento/caixa e sem sufixo de UF
 * ("Ilhéus-BA", "Ilhéus - BA", "ilheus/ba" e "Ilhéus" são o mesmo).
 */
export function municipalityKey(name: string): string {
  return normalizeMunicipality(name).replace(/\s*[-–/]\s*ba$/, "").trim();
}

/**
 * Pesquisa de município (seletor do RI): ignora acento, caixa e sufixo "-BA".
 * Ordem: nome exato, começa com o texto, alguma palavra começa com o texto,
 * contém o texto — mantendo a ordem alfabética dentro de cada grupo.
 */
export function searchMunicipalities(options: readonly string[], query: string): string[] {
  const key = municipalityKey(query);
  if (!key) return [...options];
  const groups: [string[], string[], string[], string[]] = [[], [], [], []];
  for (const option of options) {
    const name = municipalityKey(option);
    if (name === key) groups[0].push(option);
    else if (name.startsWith(key)) groups[1].push(option);
    else if (name.split(/[\s'-]+/).some((word) => word.startsWith(key))) groups[2].push(option);
    else if (name.includes(key)) groups[3].push(option);
  }
  return groups.flat();
}

/** Nome oficial correspondente ("ilheus-ba" → "Ilhéus"), ou `null` se não estiver na lista. */
export function findMunicipality(options: readonly string[], name: string): string | null {
  const key = municipalityKey(name);
  return key ? (options.find((option) => municipalityKey(option) === key) ?? null) : null;
}

/** Nome para exibição sem o sufixo de UF ("Ilhéus-BA" → "Ilhéus"). */
export function municipalityDisplay(name: string): string {
  return name.trim().replace(/\s*[-–/]\s*BA$/i, "");
}

/** `73999329734` → `(73) 99932-9734`; `7332311234` → `(73) 3231-1234`. Outros formatos: como vieram. */
export function formatPhoneBR(phone: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 11) return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  if (digits.length === 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return phone.trim() || null;
}

const BAHIA_DATE_TIME = new Intl.DateTimeFormat("pt-BR", {
  timeZone: OFFICIAL_TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Carimbo `timestamptz` → `DD/MM/AAAA HH:MM` em America/Bahia. */
export function formatBahiaDateTime(timestamp: string | null): string | null {
  if (!timestamp) return null;
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return null;
  const parts = BAHIA_DATE_TIME.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("day")}/${get("month")}/${get("year")} ${get("hour")}:${get("minute")}`;
}

/** `08:00:00`–`12:00:00` → `08:00 às 12:00`. */
export function formatTimeRange(start: string, end: string): string {
  return `${formatTime(start)} às ${formatTime(end)}`;
}

export function appointmentVolumes(appointment: AdminAppointment): PackagingVolumes {
  return {
    lavaveis: appointment.vol_lavaveis,
    nao_lavaveis: appointment.vol_nao_lavaveis,
    tampas_secundarias: appointment.vol_tampas_secundarias,
  };
}

/** Destino do agendamento. */
export interface DestinationInfo {
  kind: "RI" | "Unidade Fixa";
  municipality: string;
  location: string;
  /** `RI: Itabuna — Parque de Exposições` / `Unidade Fixa — Ilhéus-BA`. */
  label: string;
}

export function destinationOf(appointment: AdminAppointment): DestinationInfo {
  if (appointment.destination_type === "fixed_unit") {
    return {
      kind: "Unidade Fixa",
      municipality: FIXED_UNIT_MUNICIPALITY,
      location: FIXED_UNIT.name,
      label: `Unidade Fixa — ${FIXED_UNIT_MUNICIPALITY}`,
    };
  }
  const event = appointment.event;
  if (!event) return { kind: "RI", municipality: "", location: "", label: "RI (não encontrado)" };
  return {
    kind: "RI",
    municipality: event.municipality,
    location: event.location_name,
    label: `RI: ${event.municipality} — ${event.location_name}`,
  };
}

// ---------------------------------------------------------------------------
// Filtros de agendamentos
// ---------------------------------------------------------------------------

export type DestinationFilter =
  | { kind: "all" }
  | { kind: "fixed_unit" }
  | { kind: "events" }
  | { kind: "event"; eventId: string };

export interface AppointmentFilters {
  destination: DestinationFilter;
  /** `null` = todos. Compara com o município do destino **ou** do produtor. */
  municipality: string | null;
  status: AppointmentStatus | "all";
  /** `scheduled_date` de / até (inclusive), `YYYY-MM-DD` ou `null`. */
  from: string | null;
  to: string | null;
  /** Número do Comprovante (inteiro ou só o final, ex.: "1542"); vazio = todos. */
  receipt: string;
}

export const EMPTY_FILTERS: AppointmentFilters = {
  destination: { kind: "all" },
  municipality: null,
  status: "all",
  from: null,
  to: null,
  receipt: "",
};

/** Valor do `<select>` de destino ↔ filtro. */
export function destinationFilterValue(filter: DestinationFilter): string {
  return filter.kind === "event" ? `event:${filter.eventId}` : filter.kind;
}

export function parseDestinationFilter(value: string): DestinationFilter {
  if (value === "fixed_unit" || value === "events") return { kind: value };
  if (value.startsWith("event:") && value.length > "event:".length) return { kind: "event", eventId: value.slice(6) };
  return { kind: "all" };
}

export function hasActiveFilters(filters: AppointmentFilters): boolean {
  return (
    filters.destination.kind !== "all" ||
    filters.municipality !== null ||
    filters.status !== "all" ||
    filters.from !== null ||
    filters.to !== null ||
    filters.receipt.trim() !== ""
  );
}

function matchesDestination(appointment: AdminAppointment, filter: DestinationFilter): boolean {
  switch (filter.kind) {
    case "all":
      return true;
    case "fixed_unit":
      return appointment.destination_type === "fixed_unit";
    case "events":
      return appointment.destination_type === "receiving_event";
    case "event":
      return appointment.receiving_event_id === filter.eventId;
  }
}

function matchesMunicipality(appointment: AdminAppointment, municipality: string | null): boolean {
  if (!municipality) return true;
  const key = municipalityKey(municipality);
  const destination = destinationOf(appointment).municipality;
  const producer = appointment.producer?.municipality ?? "";
  return (destination !== "" && municipalityKey(destination) === key) || (producer !== "" && municipalityKey(producer) === key);
}

export function filterAppointments(
  appointments: readonly AdminAppointment[],
  filters: AppointmentFilters,
): AdminAppointment[] {
  return appointments.filter(
    (appointment) =>
      matchesDestination(appointment, filters.destination) &&
      matchesMunicipality(appointment, filters.municipality) &&
      (filters.status === "all" || appointment.status === filters.status) &&
      (filters.from === null || appointment.scheduled_date >= filters.from) &&
      (filters.to === null || appointment.scheduled_date <= filters.to) &&
      matchesReceiptNumber(appointment, filters.receipt),
  );
}

/**
 * Busca pelo Número do Comprovante (válido ou cancelado). Só números curtos
 * ("1542", "001542") comparam com a sequência; o resto procura no número todo
 * ("ARISBA-2026-001542", "2026001542"), sem ligar para traços e espaços.
 */
export function matchesReceiptNumber(appointment: Pick<AdminAppointment, "receipts">, query: string): boolean {
  const q = query.toUpperCase().replace(/[^0-9A-Z]/g, "");
  if (q === "") return true;
  return appointment.receipts.some((receipt) => {
    if (/^\d{1,7}$/.test(q)) {
      const sequence = receipt.receipt_number.split("-").pop() ?? "";
      return Number(sequence) === Number(q);
    }
    return receipt.receipt_number.toUpperCase().replace(/[^0-9A-Z]/g, "").includes(q);
  });
}

/** Ordem de trabalho: data agendada, depois agendados antes de entregues/cancelados, depois produtor. */
const STATUS_ORDER: Record<AppointmentStatus, number> = { scheduled: 0, checked_in: 1, cancelled: 2 };

export function sortAppointments(appointments: readonly AdminAppointment[]): AdminAppointment[] {
  return [...appointments].sort(
    (a, b) =>
      a.scheduled_date.localeCompare(b.scheduled_date) ||
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      (a.producer?.name ?? "").localeCompare(b.producer?.name ?? "", "pt-BR") ||
      a.id.localeCompare(b.id),
  );
}

/** Municípios para o filtro: destinos (RIs e Unidade Fixa) e produtores, sem repetição, A–Z. */
export function municipalityOptions(
  events: readonly Pick<AdminEvent, "municipality">[],
  appointments: readonly AdminAppointment[],
): string[] {
  const byKey = new Map<string, string>();
  const add = (name: string | null | undefined) => {
    if (!name?.trim()) return;
    const key = municipalityKey(name);
    if (key && !byKey.has(key)) byKey.set(key, municipalityDisplay(name));
  };
  events.forEach((event) => add(event.municipality));
  if (appointments.some((appointment) => appointment.destination_type === "fixed_unit")) add(FIXED_UNIT_MUNICIPALITY);
  appointments.forEach((appointment) => add(appointment.producer?.municipality));
  return [...byKey.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

// ---------------------------------------------------------------------------
// Totais (dimensionamento de caminhão e equipe)
// ---------------------------------------------------------------------------

export interface VolumeTotals extends PackagingVolumes {
  total: number;
}

export interface AppointmentSummary {
  counts: Record<AppointmentStatus, number>;
  /** Soma de agendados + entregues. Cancelados ficam fora. */
  volumes: VolumeTotals;
}

const zeroVolumes = (): VolumeTotals => ({ lavaveis: 0, nao_lavaveis: 0, tampas_secundarias: 0, total: 0 });

function addVolumes(totals: VolumeTotals, appointment: AdminAppointment): void {
  const volumes = appointmentVolumes(appointment);
  totals.lavaveis += volumes.lavaveis;
  totals.nao_lavaveis += volumes.nao_lavaveis;
  totals.tampas_secundarias += volumes.tampas_secundarias;
  totals.total += totalVolume(volumes);
}

export function summarizeAppointments(appointments: readonly AdminAppointment[]): AppointmentSummary {
  const counts: Record<AppointmentStatus, number> = { scheduled: 0, checked_in: 0, cancelled: 0 };
  const volumes = zeroVolumes();
  for (const appointment of appointments) {
    counts[appointment.status] += 1;
    if (appointment.status !== "cancelled") addVolumes(volumes, appointment);
  }
  return { counts, volumes };
}

/** Carga de um RI: agendamentos ativos (agendados + entregues), só agendados e volume previsto. */
export interface EventLoad {
  activeCount: number;
  scheduledCount: number;
  volumes: VolumeTotals;
}

export function eventLoads(appointments: readonly AdminAppointment[]): Map<string, EventLoad> {
  const loads = new Map<string, EventLoad>();
  for (const appointment of appointments) {
    if (!appointment.receiving_event_id || appointment.status === "cancelled") continue;
    let load = loads.get(appointment.receiving_event_id);
    if (!load) {
      load = { activeCount: 0, scheduledCount: 0, volumes: zeroVolumes() };
      loads.set(appointment.receiving_event_id, load);
    }
    load.activeCount += 1;
    if (appointment.status === "scheduled") load.scheduledCount += 1;
    addVolumes(load.volumes, appointment);
  }
  return loads;
}

export function emptyEventLoad(): EventLoad {
  return { activeCount: 0, scheduledCount: 0, volumes: zeroVolumes() };
}

// ---------------------------------------------------------------------------
// RIs
// ---------------------------------------------------------------------------

export type EventView = "upcoming_active" | "all_active" | "closed" | "all";

export const EVENT_VIEW_LABEL: Record<EventView, string> = {
  upcoming_active: "Próximos ativos",
  all_active: "Todos ativos",
  closed: "Encerrados / Desativados",
  all: "Todos",
};

/** Filtra RIs pela visão escolhida. "Encerrados" = desativados ou já passados (mais recente primeiro). */
export function filterEvents(events: readonly AdminEvent[], view: EventView, today: string): AdminEvent[] {
  const byDate = (a: AdminEvent, b: AdminEvent) =>
    a.event_date.localeCompare(b.event_date) || a.start_time.localeCompare(b.start_time);
  switch (view) {
    case "upcoming_active":
      return events.filter((event) => event.is_active && event.event_date >= today).sort(byDate);
    case "all_active":
      return events.filter((event) => event.is_active).sort(byDate);
    case "closed":
      return events
        .filter((event) => !event.is_active || event.event_date < today)
        .sort((a, b) => byDate(b, a));
    case "all":
      return [...events].sort(byDate);
  }
}

/** Valores do formulário de RI (horários `HH:MM`, como o `<input type="time">`). */
export interface EventFormValues {
  municipality: string;
  locationName: string;
  address: string;
  eventDate: string;
  startTime: string;
  endTime: string;
  notes: string;
}

export const EMPTY_EVENT_FORM: EventFormValues = {
  municipality: "",
  locationName: "",
  address: "",
  eventDate: "",
  startTime: "08:00",
  endTime: "12:00",
  notes: "",
};

export function eventToFormValues(event: AdminEvent): EventFormValues {
  return {
    // Grafia antiga ("Itabuna-BA") vira o nome oficial: salvar de novo corrige o dado.
    municipality: findMunicipality(BAHIA_MUNICIPALITIES, event.municipality) ?? event.municipality,
    locationName: event.location_name,
    address: event.address,
    eventDate: event.event_date,
    startTime: formatTime(event.start_time),
    endTime: formatTime(event.end_time),
    notes: event.notes ?? "",
  };
}

/**
 * Agendamentos `scheduled` afetados por mudar a data de um RI. `0` = não precisa
 * confirmar (data igual ou nenhum agendamento em aberto).
 */
export function scheduledAffectedByDateChange(
  event: Pick<AdminEvent, "id" | "event_date">,
  newDate: string,
  appointments: readonly AdminAppointment[],
): number {
  if (newDate === event.event_date) return 0;
  return appointments.filter((a) => a.receiving_event_id === event.id && a.status === "scheduled").length;
}
