import { isValidIsoDate } from "./deadlines";
import type { IsoDateString, PackagingVolumes } from "./types";

/** Regras puras de data e volume do agendamento de entrega. */

export type AppointmentDestinationType = "receiving_event" | "fixed_unit";

export type AppointmentDateFailure =
  /** Data anterior a hoje (America/Bahia). */
  | "past"
  /** Agendamento em RI precisa ser exatamente na data do RI. */
  | "event_date_mismatch"
  /** O RI já aconteceu. */
  | "event_past"
  /** A Unidade Fixa não recebe neste dia da semana. */
  | "fixed_unit_closed";

export type AppointmentDateCheck = { ok: true } | { ok: false; reason: AppointmentDateFailure };

export interface AppointmentDateInput {
  destination: AppointmentDestinationType;
  scheduledDate: IsoDateString;
  /** Hoje em America/Bahia (`todayInBahia()`). */
  today: IsoDateString;
  /** Data do RI escolhido (obrigatória quando destination = receiving_event). */
  eventDate?: IsoDateString | null;
  /** Dias da semana em que a Unidade Fixa recebe (0 = domingo … 6 = sábado). `null` = sem restrição. */
  fixedUnitOpenWeekdays?: readonly number[] | null;
}

/** Dia da semana (0 = domingo … 6 = sábado) de uma data civil, sem depender de fuso. */
export function isoWeekday(date: IsoDateString): number {
  if (!isValidIsoDate(date)) throw new RangeError(`Data inválida (esperado YYYY-MM-DD): "${date}"`);
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  const utc = new Date(0);
  utc.setUTCFullYear(year, month - 1, day);
  return utc.getUTCDay();
}

export function checkAppointmentDate(input: AppointmentDateInput): AppointmentDateCheck {
  const { destination, scheduledDate, today } = input;

  if (destination === "receiving_event") {
    if (!input.eventDate || input.eventDate !== scheduledDate) return { ok: false, reason: "event_date_mismatch" };
    if (input.eventDate < today) return { ok: false, reason: "event_past" };
    return { ok: true };
  }

  if (scheduledDate < today) return { ok: false, reason: "past" };
  const openWeekdays = input.fixedUnitOpenWeekdays;
  if (openWeekdays && !openWeekdays.includes(isoWeekday(scheduledDate))) {
    return { ok: false, reason: "fixed_unit_closed" };
  }
  return { ok: true };
}

export function totalVolume(volumes: PackagingVolumes): number {
  return volumes.lavaveis + volumes.nao_lavaveis + volumes.tampas_secundarias;
}
