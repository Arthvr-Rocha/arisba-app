/**
 * Job `send-deadline-alerts`: escolhe quais notas recebem aviso hoje (marcos
 * 90/60/30/7), envia um push por usuário e registra o marco SOMENTE quando
 * ao menos um aparelho do usuário recebeu (2xx). Puro e testável: banco e
 * envio entram como dependências.
 */
import {
  addDays,
  calculateDaysRemaining,
  getPendingAlertMilestone,
  isAlertMilestone,
  type AlertMilestone,
} from "./deadline-rules.ts";

/** Janela máxima de alerta: o marco menos urgente. */
export const ALERT_WINDOW_DAYS = 90;

export interface CandidateRecord {
  id: string;
  user_id: string;
  due_date: string;
  label: string | null;
}

export interface AlertLogRow {
  nfe_record_id: string;
  milestone: number;
}

export interface StoredPushSubscription {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PendingAlert {
  record: CandidateRecord;
  daysRemaining: number;
  milestone: AlertMilestone;
}

export interface NotificationPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

export interface AlertsRepository {
  /** NF-e `active` com `due_date > after` e `due_date <= until`. */
  listCandidateRecords(after: string, until: string): Promise<CandidateRecord[]>;
  listAlertLogs(recordIds: readonly string[]): Promise<AlertLogRow[]>;
  listSubscriptions(userIds: readonly string[]): Promise<StoredPushSubscription[]>;
  deleteSubscription(id: string): Promise<void>;
  /** `ON CONFLICT (nfe_record_id, milestone) DO NOTHING`; retorna quantas linhas entraram. */
  insertAlertLogs(rows: readonly { nfe_record_id: string; milestone: AlertMilestone }[]): Promise<number>;
}

/** Status HTTP do serviço de push; lança em erro de rede/endpoint recusado. */
export type PushSender = (subscription: StoredPushSubscription, payload: NotificationPayload) => Promise<number>;

export interface DispatchSummary {
  /** Notas ativas avaliadas na janela de 1 a 90 dias. */
  evaluated: number;
  /** Pushes aceitos (2xx) pelos serviços de push. */
  sent: number;
  /** Linhas novas em `nfe_alert_logs`. */
  logged: number;
  /** Inscrições apagadas por 404/410. */
  expiredRemoved: number;
  /** Envios com erro (rede, 4xx/5xx exceto 404/410). */
  failed: number;
}

/** `{ after, until }` para `due_date > today` e `due_date <= today + 90`. */
export function candidateWindow(today: string): { after: string; until: string } {
  return { after: today, until: addDays(today, ALERT_WINDOW_DAYS) };
}

/**
 * Para cada nota, só o marco mais urgente já atingido (`getPendingAlertMilestone`).
 * Marcos menos urgentes que ficaram para trás nunca disparam retroativamente.
 */
export function selectPendingAlerts(
  records: readonly CandidateRecord[],
  logs: readonly AlertLogRow[],
  today: string,
): PendingAlert[] {
  const sentByRecord = new Map<string, AlertMilestone[]>();
  for (const log of logs) {
    if (!isAlertMilestone(log.milestone)) continue;
    const list = sentByRecord.get(log.nfe_record_id) ?? [];
    list.push(log.milestone);
    sentByRecord.set(log.nfe_record_id, list);
  }

  const pending: PendingAlert[] = [];
  for (const record of records) {
    const daysRemaining = calculateDaysRemaining(record.due_date, today);
    if (daysRemaining < 1 || daysRemaining > ALERT_WINDOW_DAYS) continue;
    const milestone = getPendingAlertMilestone(daysRemaining, sentByRecord.get(record.id) ?? []);
    if (milestone !== null) pending.push({ record, daysRemaining, milestone });
  }
  return pending;
}

export function groupAlertsByUser(alerts: readonly PendingAlert[]): Map<string, PendingAlert[]> {
  const byUser = new Map<string, PendingAlert[]>();
  for (const alert of alerts) {
    const list = byUser.get(alert.record.user_id) ?? [];
    list.push(alert);
    byUser.set(alert.record.user_id, list);
  }
  for (const list of byUser.values()) list.sort((a, b) => a.daysRemaining - b.daysRemaining);
  return byUser;
}

const MAX_LABEL_LENGTH = 24;

function shortLabel(label: string | null): string | null {
  const trimmed = label?.trim();
  if (!trimmed) return null;
  return trimmed.length > MAX_LABEL_LENGTH ? `${trimmed.slice(0, MAX_LABEL_LENGTH - 1)}…` : trimmed;
}

function daysText(days: number): string {
  return days === 1 ? "1 dia" : `${days} dias`;
}

/**
 * Texto da notificação, visível na tela de bloqueio: sem nome, CPF, chave da
 * NF-e ou município — só os dias e o apelido curto que o produtor deu à nota.
 */
export function buildNotificationPayload(alerts: readonly PendingAlert[]): NotificationPayload {
  const sorted = [...alerts].sort((a, b) => a.daysRemaining - b.daysRemaining);
  const first = sorted[0];
  if (!first) throw new RangeError("Sem alertas para montar a notificação.");

  let body: string;
  if (sorted.length === 1) {
    const label = shortLabel(first.record.label);
    const target = label ? `da nota “${label}”` : "de uma nota fiscal";
    body =
      first.daysRemaining === 1
        ? `Falta 1 dia para devolver as embalagens ${target}. Toque para ver.`
        : `Faltam ${first.daysRemaining} dias para devolver as embalagens ${target}. Toque para ver.`;
  } else {
    body = `${sorted.length} notas com prazo de devolução chegando. A mais próxima vence em ${daysText(first.daysRemaining)}. Toque para ver.`;
  }

  return { title: "Prazo de devolução — ARISBA", body, url: "/prazos", tag: "arisba-prazos" };
}

function isExpiredStatus(status: number): boolean {
  return status === 404 || status === 410;
}

export interface RunDeadlineAlertsOptions {
  repository: AlertsRepository;
  send: PushSender;
  today: string;
  onError?: (context: string, error: unknown) => void;
}

/** Orquestra o job. Rodar duas vezes no mesmo dia nunca reenvia (idempotência via `nfe_alert_logs`). */
export async function runDeadlineAlerts(options: RunDeadlineAlertsOptions): Promise<DispatchSummary> {
  const { repository, send, today } = options;
  const summary: DispatchSummary = { evaluated: 0, sent: 0, logged: 0, expiredRemoved: 0, failed: 0 };

  const { after, until } = candidateWindow(today);
  const records = await repository.listCandidateRecords(after, until);
  summary.evaluated = records.length;
  if (records.length === 0) return summary;

  const logs = await repository.listAlertLogs(records.map((record) => record.id));
  const byUser = groupAlertsByUser(selectPendingAlerts(records, logs, today));
  if (byUser.size === 0) return summary;

  const subscriptions = await repository.listSubscriptions([...byUser.keys()]);
  const subscriptionsByUser = new Map<string, StoredPushSubscription[]>();
  for (const subscription of subscriptions) {
    const list = subscriptionsByUser.get(subscription.user_id) ?? [];
    list.push(subscription);
    subscriptionsByUser.set(subscription.user_id, list);
  }

  for (const [userId, alerts] of byUser) {
    // Sem push ativo: o marco NÃO é queimado (o produtor recebe quando ativar).
    const targets = subscriptionsByUser.get(userId) ?? [];
    if (targets.length === 0) continue;

    const payload = buildNotificationPayload(alerts);
    const results = await Promise.all(
      targets.map(async (subscription) => {
        try {
          const status = await send(subscription, payload);
          if (status >= 200 && status < 300) return "sent" as const;
          if (isExpiredStatus(status)) {
            await repository.deleteSubscription(subscription.id);
            return "expired" as const;
          }
          options.onError?.(`push ${status}`, null);
          return "failed" as const;
        } catch (error) {
          options.onError?.("push", error);
          return "failed" as const;
        }
      }),
    );

    const delivered = results.filter((result) => result === "sent").length;
    summary.sent += delivered;
    summary.expiredRemoved += results.filter((result) => result === "expired").length;
    summary.failed += results.filter((result) => result === "failed").length;

    if (delivered > 0) {
      try {
        summary.logged += await repository.insertAlertLogs(
          alerts.map((alert) => ({ nfe_record_id: alert.record.id, milestone: alert.milestone })),
        );
      } catch (error) {
        // Push já foi entregue; o próximo dia pode repetir este aviso. Registra e segue.
        options.onError?.("nfe_alert_logs", error);
      }
    }
  }

  return summary;
}
