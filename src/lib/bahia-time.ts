import { OFFICIAL_TIME_ZONE } from "@/domain/types";

const BAHIA_DATE_TIME = new Intl.DateTimeFormat("pt-BR", {
  timeZone: OFFICIAL_TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Carimbo `timestamptz` → `DD/MM/AAAA HH:MM` em America/Bahia. Vazio ou inválido → `null`. */
export function formatBahiaDateTime(timestamp: string | null | undefined): string | null {
  if (!timestamp) return null;
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return null;
  const parts = BAHIA_DATE_TIME.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("day")}/${get("month")}/${get("year")} ${get("hour")}:${get("minute")}`;
}
