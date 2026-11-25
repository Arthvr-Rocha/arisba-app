import { calculateDaysRemaining, getUrgencyStatus } from "@/domain/deadlines";
import type { UrgencyStatus } from "@/domain/types";

/** Regras de exibição da tela de prazos (puras, sem React). */

export interface DeadlineInfo {
  daysRemaining: number;
  urgency: UrgencyStatus;
}

export function describeDeadline(dueDate: string, today: string): DeadlineInfo {
  const daysRemaining = calculateDaysRemaining(dueDate, today);
  return { daysRemaining, urgency: getUrgencyStatus(daysRemaining) };
}

const URGENCY_RANK: Record<UrgencyStatus, number> = { vencido: 0, vermelho: 1, amarelo: 2, verde: 3 };

interface SortableRecord {
  id: string;
  due_date: string;
  status: "active" | "returned";
  returned_at: string | null;
}

/** Pendentes: vencido → vermelho → amarelo → verde e, em cada faixa, vencimento mais próximo. */
export function sortPendingByUrgency<T extends SortableRecord>(records: readonly T[], today: string): T[] {
  return [...records].sort((a, b) => {
    const rank =
      URGENCY_RANK[describeDeadline(a.due_date, today).urgency] -
      URGENCY_RANK[describeDeadline(b.due_date, today).urgency];
    if (rank !== 0) return rank;
    if (a.due_date !== b.due_date) return a.due_date < b.due_date ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/** Separa em Pendentes (ordenadas por urgência) e Devolvidas (mais recentes primeiro). */
export function splitNfeRecords<T extends SortableRecord>(
  records: readonly T[],
  today: string,
): { pending: T[]; returned: T[] } {
  const pending = sortPendingByUrgency(
    records.filter((record) => record.status === "active"),
    today,
  );
  const returned = records
    .filter((record) => record.status === "returned")
    .sort((a, b) => (b.returned_at ?? "").localeCompare(a.returned_at ?? ""));
  return { pending, returned };
}

export function daysRemainingLabel(daysRemaining: number): string {
  if (daysRemaining > 1) return `Faltam ${daysRemaining} dias`;
  if (daysRemaining === 1) return "Falta 1 dia";
  if (daysRemaining === 0) return "Venceu hoje";
  if (daysRemaining === -1) return "Vencida há 1 dia";
  return `Vencida há ${-daysRemaining} dias`;
}

export const URGENCY_LABEL: Record<UrgencyStatus, string> = {
  verde: "No prazo",
  amarelo: "Atenção",
  vermelho: "Urgente",
  vencido: "Vencida",
};

/** `2026-08-10` → `10/08/2026`. */
export function formatIsoDateBR(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split("-");
  return year && month && day ? `${day}/${month}/${year}` : iso;
}

/** Mostra só o começo (UF+AAMM) e o fim da chave: `2924 11 … 6787`. */
export function maskChNFe(chNFe: string): string {
  if (chNFe.length !== 44) return chNFe;
  return `${chNFe.slice(0, 4)} ${chNFe.slice(4, 6)} … ${chNFe.slice(-4)}`;
}
