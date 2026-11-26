/**
 * Espelho, para o Deno, das regras de prazo de `src/domain/deadlines.ts`
 * (a Edge Function não resolve o alias `@/` nem imports sem extensão do app).
 *
 * NÃO edite só aqui: `deadline-rules.test.ts` compara este arquivo com o
 * domínio do app em milhares de combinações e falha se divergirem.
 */

export const ALERT_MILESTONES = [90, 60, 30, 7] as const;
export type AlertMilestone = (typeof ALERT_MILESTONES)[number];

/** Fuso oficial para todos os cálculos de data. */
export const OFFICIAL_TIME_ZONE = "America/Bahia";

const MS_PER_DAY = 86_400_000;
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function toEpochDay(value: string): number {
  const match = ISO_DATE_PATTERN.exec(value);
  if (!match) throw new RangeError(`Data inválida (esperado YYYY-MM-DD): "${value}"`);
  const date = new Date(0);
  date.setUTCFullYear(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const epochDay = Math.round(date.getTime() / MS_PER_DAY);
  if (fromEpochDay(epochDay) !== value) throw new RangeError(`Data inexistente: "${value}"`);
  return epochDay;
}

function fromEpochDay(epochDay: number): string {
  return new Date(epochDay * MS_PER_DAY).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  return fromEpochDay(toEpochDay(date) + days);
}

export function calculateDaysRemaining(dueDate: string, referenceDate: string): number {
  return toEpochDay(dueDate) - toEpochDay(referenceDate);
}

/** Mesmo contrato de `getPendingAlertMilestone` do domínio: só o marco mais urgente atingido. */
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

export function isAlertMilestone(value: number): value is AlertMilestone {
  return (ALERT_MILESTONES as readonly number[]).includes(value);
}

/** Data civil de hoje em `America/Bahia`. */
export function todayInBahia(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: OFFICIAL_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes): string => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}
