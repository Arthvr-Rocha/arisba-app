import { daysRemainingLabel, describeDeadline } from "./deadline-view";

/**
 * Resumo puro do Banner de Alertas In-App (`/inicio` e `/offline`).
 * Faixas do semáforo (America/Bahia): `vencido` (<= 0 dia) e `vermelho`
 * (1 a 30 dias) disparam o banner; `amarelo` (31 a 60) só entra como
 * informação extra, nunca sozinho.
 */

interface AlertableRecord {
  id: string;
  due_date: string;
  status: "active" | "returned";
  label: string | null;
}

export interface MostUrgentNote {
  id: string;
  label: string | null;
  dueDate: string;
  daysRemaining: number;
}

export interface DeadlineAlertSummary {
  overdue: number;
  urgent: number;
  attention: number;
  mostUrgent: MostUrgentNote;
}

/** `null` quando não há nota ativa vencida nem vencendo em até 30 dias. */
export function summarizeDeadlineAlerts(
  records: readonly AlertableRecord[],
  today: string,
): DeadlineAlertSummary | null {
  let overdue = 0;
  let urgent = 0;
  let attention = 0;
  let mostUrgent: MostUrgentNote | null = null;

  for (const record of records) {
    if (record.status !== "active") continue;
    const { daysRemaining, urgency } = describeDeadline(record.due_date, today);
    if (urgency === "amarelo") attention += 1;
    if (urgency !== "vencido" && urgency !== "vermelho") continue;
    if (urgency === "vencido") overdue += 1;
    else urgent += 1;
    if (
      !mostUrgent ||
      daysRemaining < mostUrgent.daysRemaining ||
      (daysRemaining === mostUrgent.daysRemaining && record.id < mostUrgent.id)
    ) {
      mostUrgent = { id: record.id, label: record.label, dueDate: record.due_date, daysRemaining };
    }
  }

  return mostUrgent ? { overdue, urgent, attention, mostUrgent } : null;
}

function plural(count: number, singular: string, pluralForm: string): string {
  return count === 1 ? singular : pluralForm;
}

const MAX_LABEL_LENGTH = 40;

function shortLabel(label: string): string {
  const trimmed = label.trim();
  return trimmed.length > MAX_LABEL_LENGTH ? `${trimmed.slice(0, MAX_LABEL_LENGTH - 1)}…` : trimmed;
}

export interface AlertBannerText {
  title: string;
  detail: string;
  extra: string | null;
}

/** Textos diretos em pt-BR para o banner. */
export function alertBannerText(summary: DeadlineAlertSummary): AlertBannerText {
  const { overdue, urgent, attention, mostUrgent } = summary;

  let title: string;
  if (overdue > 0 && urgent > 0) {
    title =
      `${overdue} ${plural(overdue, "nota vencida", "notas vencidas")} e ` +
      `${urgent} vencendo em até 30 dias`;
  } else if (overdue > 0) {
    title = `${overdue} ${plural(overdue, "nota com prazo vencido", "notas com prazo vencido")}`;
  } else {
    title = `${urgent} ${plural(urgent, "nota vence", "notas vencem")} em até 30 dias`;
  }

  const name = mostUrgent.label?.trim() ? `“${shortLabel(mostUrgent.label)}”` : "Nota sem apelido";
  const detail = `Mais urgente: ${name} — ${daysRemainingLabel(mostUrgent.daysRemaining)}.`;

  const extra =
    attention > 0
      ? `${attention === 1 ? "Outra nota vence" : `Outras ${attention} notas vencem`} em até 60 dias.`
      : null;

  return { title, detail, extra };
}
