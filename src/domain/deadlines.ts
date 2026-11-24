import {
  ALERT_MILESTONES,
  OFFICIAL_TIME_ZONE,
  RETURN_DEADLINE_DAYS,
  type AlertMilestone,
  type IsoDateString,
  type UrgencyStatus,
} from "./types";

const MS_PER_DAY = 86_400_000;
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

function parseIsoDateParts(value: string): { year: number; month: number; day: number } | null {
  const match = ISO_DATE_PATTERN.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
    return null;
  }
  return { year, month, day };
}

/** `true` se `value` está no formato `YYYY-MM-DD` e existe no calendário. */
export function isValidIsoDate(value: string): value is IsoDateString {
  return parseIsoDateParts(value) !== null;
}

/** Converte uma data civil em número de dias desde 1970-01-01 (aritmética UTC pura). */
function toEpochDay(value: IsoDateString): number {
  const parts = parseIsoDateParts(value);
  if (!parts) throw new RangeError(`Data inválida (esperado YYYY-MM-DD): "${value}"`);
  const date = new Date(0);
  date.setUTCFullYear(parts.year, parts.month - 1, parts.day);
  return Math.round(date.getTime() / MS_PER_DAY);
}

function fromEpochDay(epochDay: number): IsoDateString {
  return new Date(epochDay * MS_PER_DAY).toISOString().slice(0, 10);
}

/** Soma `days` dias corridos a uma data civil. */
export function addDays(date: IsoDateString, days: number): IsoDateString {
  return fromEpochDay(toEpochDay(date) + days);
}

/** Vencimento legal: data de emissão da NF-e + 365 dias corridos. */
export function calculateDueDate(emissionDate: IsoDateString): IsoDateString {
  return addDays(emissionDate, RETURN_DEADLINE_DAYS);
}

/** Dias inteiros entre `referenceDate` e `dueDate` (`dueDate - referenceDate`). */
export function calculateDaysRemaining(dueDate: IsoDateString, referenceDate: IsoDateString): number {
  return toEpochDay(dueDate) - toEpochDay(referenceDate);
}

export function getUrgencyStatus(daysRemaining: number): UrgencyStatus {
  if (daysRemaining > 60) return "verde";
  if (daysRemaining > 30) return "amarelo";
  if (daysRemaining > 0) return "vermelho";
  return "vencido";
}

/**
 * Marco de alerta a disparar agora, ou `null`.
 *
 * Considera apenas o marco mais urgente já atingido (`daysRemaining <= marco`).
 * Marcos menos urgentes que ficaram para trás sem envio são tratados como
 * superados: o produtor nunca recebe um aviso de "60 dias" quando faltam 28.
 */
export function getPendingAlertMilestone(
  daysRemaining: number,
  sentMilestones: readonly AlertMilestone[],
): AlertMilestone | null {
  if (daysRemaining <= 0) return null;
  let mostUrgentReached: AlertMilestone | null = null;
  for (const milestone of ALERT_MILESTONES) {
    if (daysRemaining <= milestone) mostUrgentReached = milestone;
  }
  if (mostUrgentReached === null || sentMilestones.includes(mostUrgentReached)) return null;
  return mostUrgentReached;
}

/** Data civil de hoje no fuso oficial `America/Bahia`. */
export function todayInBahia(now: Date = new Date()): IsoDateString {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: OFFICIAL_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}
