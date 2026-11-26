import { describe, expect, it } from "vitest";
import type { AlertMilestone } from "./deadline-rules.ts";
import {
  buildNotificationPayload,
  candidateWindow,
  groupAlertsByUser,
  runDeadlineAlerts,
  selectPendingAlerts,
  type AlertLogRow,
  type AlertsRepository,
  type CandidateRecord,
  type NotificationPayload,
  type PendingAlert,
  type StoredPushSubscription,
} from "./milestone-dispatch.ts";

const TODAY = "2026-11-25";
const ANA = "11111111-1111-4111-8111-111111111111";
const BETO = "22222222-2222-4222-8222-222222222222";

let nextId = 0;
function uuid(): string {
  nextId += 1;
  return `00000000-0000-4000-8000-${String(nextId).padStart(12, "0")}`;
}

function due(daysFromToday: number): string {
  const date = new Date(`${TODAY}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + daysFromToday);
  return date.toISOString().slice(0, 10);
}

function record(userId: string, daysRemaining: number, label: string | null = null): CandidateRecord {
  return { id: uuid(), user_id: userId, due_date: due(daysRemaining), label };
}

function subscription(userId: string, endpoint = `https://fcm.googleapis.com/fcm/send/${uuid()}`): StoredPushSubscription {
  return { id: uuid(), user_id: userId, endpoint, p256dh: "p256dh", auth: "auth" };
}

/** Banco em memória com a mesma semântica das queries/constraints reais. */
class FakeRepository implements AlertsRepository {
  records: CandidateRecord[] = [];
  logs: AlertLogRow[] = [];
  subscriptions: StoredPushSubscription[] = [];
  failLogInsert = false;
  queries: { after: string; until: string }[] = [];

  async listCandidateRecords(after: string, until: string) {
    this.queries.push({ after, until });
    return this.records.filter((r) => r.due_date > after && r.due_date <= until);
  }
  async listAlertLogs(recordIds: readonly string[]) {
    return this.logs.filter((log) => recordIds.includes(log.nfe_record_id));
  }
  async listSubscriptions(userIds: readonly string[]) {
    return this.subscriptions.filter((s) => userIds.includes(s.user_id));
  }
  async deleteSubscription(id: string) {
    this.subscriptions = this.subscriptions.filter((s) => s.id !== id);
  }
  async insertAlertLogs(rows: readonly { nfe_record_id: string; milestone: AlertMilestone }[]) {
    if (this.failLogInsert) throw new Error("db down");
    let inserted = 0;
    for (const row of rows) {
      const exists = this.logs.some((l) => l.nfe_record_id === row.nfe_record_id && l.milestone === row.milestone);
      if (!exists) {
        this.logs.push({ ...row });
        inserted += 1;
      }
    }
    return inserted;
  }
}

function recordingSender(statusFor: (s: StoredPushSubscription) => number | Error = () => 201) {
  const sent: { subscription: StoredPushSubscription; payload: NotificationPayload }[] = [];
  const send = async (s: StoredPushSubscription, payload: NotificationPayload) => {
    sent.push({ subscription: s, payload });
    const result = statusFor(s);
    if (result instanceof Error) throw result;
    return result;
  };
  return { send, sent };
}

describe("candidateWindow", () => {
  it("due_date > hoje e <= hoje + 90", () => {
    expect(candidateWindow(TODAY)).toEqual({ after: "2026-11-25", until: "2027-02-23" });
  });
});

describe("selectPendingAlerts", () => {
  it.each([
    [91, [], null],
    [90, [], 90],
    [61, [], 90],
    [60, [], 60],
    [45, [], 60],
    [30, [], 30],
    [8, [], 30],
    [7, [], 7],
    [1, [], 7],
    [0, [], null],
    [-3, [], null],
    [60, [90], 60],
    [60, [90, 60], null],
    [28, [90], 30],
    [28, [], 30],
    [5, [90, 60, 30], 7],
    [5, [7], null],
  ] as const)("%i dias, já enviados %j → %s", (days, sent, expected) => {
    const r = record(ANA, days);
    const logs = sent.map((milestone) => ({ nfe_record_id: r.id, milestone }));
    const pending = selectPendingAlerts([r], logs, TODAY);
    expect(pending[0]?.milestone ?? null).toBe(expected);
  });

  it("nunca dispara marco anterior já superado (28 dias sem nada enviado → só o de 30)", () => {
    const r = record(ANA, 28);
    expect(selectPendingAlerts([r], [], TODAY)).toEqual([{ record: r, daysRemaining: 28, milestone: 30 }]);
  });

  it("ignora logs com marco desconhecido e de outras notas", () => {
    const r = record(ANA, 50);
    const pending = selectPendingAlerts(
      [r],
      [
        { nfe_record_id: r.id, milestone: 45 },
        { nfe_record_id: uuid(), milestone: 60 },
      ],
      TODAY,
    );
    expect(pending[0]?.milestone).toBe(60);
  });
});

describe("groupAlertsByUser / buildNotificationPayload", () => {
  function alert(userId: string, days: number, milestone: AlertMilestone, label: string | null = null): PendingAlert {
    return { record: record(userId, days, label), daysRemaining: days, milestone };
  }

  it("agrupa por usuário, mais urgente primeiro", () => {
    const groups = groupAlertsByUser([alert(ANA, 60, 60), alert(BETO, 7, 7), alert(ANA, 6, 7)]);
    expect([...groups.keys()]).toEqual([ANA, BETO]);
    expect(groups.get(ANA)?.map((a) => a.daysRemaining)).toEqual([6, 60]);
  });

  it("1 nota com apelido curto", () => {
    expect(buildNotificationPayload([alert(ANA, 30, 30, "Soja safra 26")])).toEqual({
      title: "Prazo de devolução — ARISBA",
      body: "Faltam 30 dias para devolver as embalagens da nota “Soja safra 26”. Toque para ver.",
      url: "/prazos",
      tag: "arisba-prazos",
    });
  });

  it("1 nota sem apelido, 1 dia (singular)", () => {
    expect(buildNotificationPayload([alert(ANA, 1, 7)]).body).toBe(
      "Falta 1 dia para devolver as embalagens de uma nota fiscal. Toque para ver.",
    );
  });

  it("apelido longo é encurtado (tela de bloqueio)", () => {
    expect(buildNotificationPayload([alert(ANA, 7, 7, "Fazenda Boa Esperança lote 2026 soja")]).body).toContain(
      "“Fazenda Boa Esperança l…”",
    );
  });

  it("várias notas: contagem e a mais próxima, sem apelidos", () => {
    const payload = buildNotificationPayload([alert(ANA, 60, 60, "Milho"), alert(ANA, 7, 7, "Soja")]);
    expect(payload.body).toBe("2 notas com prazo de devolução chegando. A mais próxima vence em 7 dias. Toque para ver.");
    expect(payload.body).not.toContain("Soja");
  });

  it("lista vazia é erro de programação", () => {
    expect(() => buildNotificationPayload([])).toThrow(RangeError);
  });
});

describe("runDeadlineAlerts", () => {
  it("consulta só a janela 1..90 dias em America/Bahia", async () => {
    const repository = new FakeRepository();
    await runDeadlineAlerts({ repository, send: recordingSender().send, today: TODAY });
    expect(repository.queries).toEqual([{ after: "2026-11-25", until: "2027-02-23" }]);
  });

  it("envia 1 push por usuário, grava o marco e não reenvia no mesmo dia", async () => {
    const repository = new FakeRepository();
    const soja = record(ANA, 30, "Soja");
    const milho = record(ANA, 60, "Milho");
    repository.records = [soja, milho, record(ANA, 120), record(ANA, 0)];
    repository.subscriptions = [subscription(ANA)];
    const sender = recordingSender();

    const first = await runDeadlineAlerts({ repository, send: sender.send, today: TODAY });
    expect(first).toEqual({ evaluated: 2, sent: 1, logged: 2, expiredRemoved: 0, failed: 0 });
    expect(sender.sent).toHaveLength(1);
    expect(repository.logs).toEqual([
      { nfe_record_id: soja.id, milestone: 30 },
      { nfe_record_id: milho.id, milestone: 60 },
    ]);

    const second = await runDeadlineAlerts({ repository, send: sender.send, today: TODAY });
    expect(second).toEqual({ evaluated: 2, sent: 0, logged: 0, expiredRemoved: 0, failed: 0 });
    expect(sender.sent).toHaveLength(1);
  });

  it("sem push ativo: não envia e NÃO queima o marco (envia quando o produtor ativar)", async () => {
    const repository = new FakeRepository();
    const r = record(BETO, 25);
    repository.records = [r];
    const sender = recordingSender();

    expect(await runDeadlineAlerts({ repository, send: sender.send, today: TODAY })).toEqual({
      evaluated: 1,
      sent: 0,
      logged: 0,
      expiredRemoved: 0,
      failed: 0,
    });
    expect(repository.logs).toHaveLength(0);

    repository.subscriptions = [subscription(BETO)];
    const later = await runDeadlineAlerts({ repository, send: sender.send, today: TODAY });
    expect(later.sent).toBe(1);
    expect(repository.logs).toEqual([{ nfe_record_id: r.id, milestone: 30 }]);
  });

  it("rede falhou em todos os aparelhos: marco fica para a próxima execução", async () => {
    const repository = new FakeRepository();
    repository.records = [record(ANA, 7)];
    repository.subscriptions = [subscription(ANA), subscription(ANA)];
    const sender = recordingSender(() => new TypeError("network"));
    const errors: string[] = [];

    const summary = await runDeadlineAlerts({
      repository,
      send: sender.send,
      today: TODAY,
      onError: (context) => errors.push(context),
    });
    expect(summary).toEqual({ evaluated: 1, sent: 0, logged: 0, expiredRemoved: 0, failed: 2 });
    expect(repository.logs).toHaveLength(0);
    expect(errors).toEqual(["push", "push"]);
  });

  it("404/410 apagam a inscrição; 500 conta como falha; um 2xx basta para gravar", async () => {
    const repository = new FakeRepository();
    const r = record(ANA, 60);
    repository.records = [r];
    const ok = subscription(ANA, "https://fcm.googleapis.com/ok");
    const gone = subscription(ANA, "https://fcm.googleapis.com/gone");
    const missing = subscription(ANA, "https://web.push.apple.com/missing");
    const broken = subscription(ANA, "https://fcm.googleapis.com/broken");
    repository.subscriptions = [ok, gone, missing, broken];
    const status: Record<string, number> = {
      [ok.endpoint]: 201,
      [gone.endpoint]: 410,
      [missing.endpoint]: 404,
      [broken.endpoint]: 500,
    };

    const summary = await runDeadlineAlerts({
      repository,
      send: recordingSender((s) => status[s.endpoint] ?? 500).send,
      today: TODAY,
    });
    expect(summary).toEqual({ evaluated: 1, sent: 1, logged: 1, expiredRemoved: 2, failed: 1 });
    expect(repository.subscriptions.map((s) => s.endpoint).sort()).toEqual([broken.endpoint, ok.endpoint].sort());
    expect(repository.logs).toEqual([{ nfe_record_id: r.id, milestone: 60 }]);
  });

  it("só 410: apaga e não grava o marco", async () => {
    const repository = new FakeRepository();
    repository.records = [record(ANA, 7)];
    repository.subscriptions = [subscription(ANA)];
    const summary = await runDeadlineAlerts({ repository, send: recordingSender(() => 410).send, today: TODAY });
    expect(summary).toEqual({ evaluated: 1, sent: 0, logged: 0, expiredRemoved: 1, failed: 0 });
    expect(repository.subscriptions).toHaveLength(0);
    expect(repository.logs).toHaveLength(0);
  });

  it("cada usuário recebe só os próprios avisos", async () => {
    const repository = new FakeRepository();
    repository.records = [record(ANA, 7, "Ana nota"), record(BETO, 30, "Beto nota")];
    const anaSub = subscription(ANA);
    const betoSub = subscription(BETO);
    repository.subscriptions = [anaSub, betoSub];
    const sender = recordingSender();

    await runDeadlineAlerts({ repository, send: sender.send, today: TODAY });
    const byEndpoint = new Map(sender.sent.map((s) => [s.subscription.endpoint, s.payload.body]));
    expect(byEndpoint.get(anaSub.endpoint)).toContain("Ana nota");
    expect(byEndpoint.get(anaSub.endpoint)).not.toContain("Beto");
    expect(byEndpoint.get(betoSub.endpoint)).toContain("Beto nota");
  });

  it("marcos avançam com os dias: 90 → 60 → 30 → 7, um por vez", async () => {
    const repository = new FakeRepository();
    const r: CandidateRecord = { id: uuid(), user_id: ANA, due_date: "2027-02-23", label: null };
    repository.records = [r];
    repository.subscriptions = [subscription(ANA)];
    const sender = recordingSender();

    for (const today of ["2026-11-25", "2026-11-26", "2026-12-25", "2026-12-26", "2027-01-24", "2027-02-16", "2027-02-22"]) {
      await runDeadlineAlerts({ repository, send: sender.send, today });
    }
    expect(repository.logs.map((l) => l.milestone)).toEqual([90, 60, 30, 7]);
    expect(sender.sent).toHaveLength(4);
  });

  it("falha ao gravar o log não derruba o job (segue para os outros usuários)", async () => {
    const repository = new FakeRepository();
    repository.records = [record(ANA, 7), record(BETO, 7)];
    repository.subscriptions = [subscription(ANA), subscription(BETO)];
    repository.failLogInsert = true;
    const errors: string[] = [];

    const summary = await runDeadlineAlerts({
      repository,
      send: recordingSender().send,
      today: TODAY,
      onError: (context) => errors.push(context),
    });
    expect(summary.sent).toBe(2);
    expect(summary.logged).toBe(0);
    expect(errors).toEqual(["nfe_alert_logs", "nfe_alert_logs"]);
  });
});
