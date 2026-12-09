import { isoWeekday } from "@/domain/appointments";
import { calculateDaysRemaining } from "@/domain/deadlines";
import type { Tables } from "@/lib/database.types";
import type { LocalAppointment } from "@/lib/offline/db";
import { formatIsoDateBR } from "@/lib/nfe/deadline-view";

/** Regras de exibição da agenda (puras, sem React). */

const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"] as const;

/** `2026-12-10` → `Quinta, 10/12/2026`. */
export function formatWeekdayDate(iso: string): string {
  return `${WEEKDAYS[isoWeekday(iso)]}, ${formatIsoDateBR(iso)}`;
}

/** `08:00:00` → `08:00`. */
export function formatTime(time: string): string {
  return time.slice(0, 5);
}

/** Compara municípios ignorando acento e caixa ("Ilhéus" = "ilheus"). */
export function normalizeMunicipality(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();
}

const UF_SUFFIX = /\s*[-–/]\s*BA$/i;

/** Chave do município: sem acento, caixa nem sufixo de UF ("Ilhéus - BA" = "ilheus"). */
function municipalityMatchKey(name: string): string {
  return normalizeMunicipality(name.trim().replace(UF_SUFFIX, ""));
}

/** Municípios presentes nos RIs, em ordem alfabética (pt-BR), sem repetição nem sufixo de UF. */
export function municipalitiesOf(events: readonly Pick<Tables<"receiving_events">, "municipality">[]): string[] {
  const byKey = new Map<string, string>();
  for (const event of events) {
    const key = municipalityMatchKey(event.municipality);
    if (key && !byKey.has(key)) byKey.set(key, event.municipality.trim().replace(UF_SUFFIX, ""));
  }
  return [...byKey.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

/** Filtra RIs por município; `null` = todos. */
export function filterEventsByMunicipality<T extends Pick<Tables<"receiving_events">, "municipality">>(
  events: readonly T[],
  municipality: string | null,
): T[] {
  if (!municipality) return [...events];
  const key = municipalityMatchKey(municipality);
  return events.filter((event) => municipalityMatchKey(event.municipality) === key);
}

/**
 * Município inicial do filtro: o do perfil, se houver RI nele; senão todos (`null`).
 * Devolve o nome como aparece nos RIs.
 */
export function initialMunicipalityFilter(options: readonly string[], profileMunicipality: string | null): string | null {
  if (!profileMunicipality) return null;
  const key = municipalityMatchKey(profileMunicipality);
  return options.find((option) => municipalityMatchKey(option) === key) ?? null;
}

/**
 * Meus agendamentos: próximos agendados primeiro (data mais próxima), depois o
 * histórico (entregues/cancelados/passados) do mais recente ao mais antigo.
 */
export function splitMyAppointments(
  appointments: readonly LocalAppointment[],
  today: string,
): { upcoming: LocalAppointment[]; history: LocalAppointment[] } {
  const upcoming = appointments
    .filter((a) => a.status === "scheduled" && a.scheduled_date >= today)
    .sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date));
  const history = appointments
    .filter((a) => !(a.status === "scheduled" && a.scheduled_date >= today))
    .sort((a, b) => b.scheduled_date.localeCompare(a.scheduled_date));
  return { upcoming, history };
}

/** Janela do aviso na aba Agenda: entrega de hoje até daqui a 7 dias. */
export const APPOINTMENT_SOON_DAYS = 7;

/**
 * Dias até o Agendamento ativo mais próximo, se ele cair de hoje (0) até
 * `APPOINTMENT_SOON_DAYS`; senão `null`. `today` vem de `todayInBahia()`.
 */
export function nextAppointmentWithinDays(
  appointments: readonly Pick<LocalAppointment, "status" | "scheduled_date">[],
  today: string,
): number | null {
  let nearest: number | null = null;
  for (const appointment of appointments) {
    if (appointment.status !== "scheduled") continue;
    const days = calculateDaysRemaining(appointment.scheduled_date, today);
    if (days < 0 || days > APPOINTMENT_SOON_DAYS) continue;
    if (nearest === null || days < nearest) nearest = days;
  }
  return nearest;
}

export const APPOINTMENT_STATUS_LABEL: Record<LocalAppointment["status"], string> = {
  scheduled: "Agendado",
  checked_in: "Entregue",
  cancelled: "Cancelado",
};
