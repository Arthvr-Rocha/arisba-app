import { describe, expect, it } from "vitest";
import type { StaffRole } from "@/domain/types";
import type { RemoteFailureKind, RemoteResult } from "@/lib/offline/nfe-repository";
import { adminAppointment, adminEvent, adminReceipt } from "./admin-fixtures.test-helpers";
import type {
  AdminRemoteRepository,
  AppointmentAdminPatch,
  CheckInPayload,
  CheckInRpcResult,
  ReceivingEventPatch,
  ReceivingEventPayload,
  UndoCheckInRpcResult,
} from "./admin-repository";
import { ADMIN_MESSAGES, AdminService, alreadyCheckedInMessage, type CheckInInput } from "./admin-service";
import type { AdminAppointment, AdminEvent, AppointmentStatus } from "./admin-types";
import { EMPTY_EVENT_FORM, eventToFormValues, type EventFormValues } from "./admin-view";

const NOW = new Date("2026-11-26T15:00:00Z"); // 12:00 na Bahia
const TODAY = "2026-11-26";

/** Servidor em memória que imita o filtro por status e o carimbo do trigger. */
class FakeAdminRemote implements AdminRemoteRepository {
  events = new Map<string, AdminEvent>();
  appointments = new Map<string, AdminAppointment>();
  failWith: RemoteFailureKind | null = null;
  inserted: ReceivingEventPayload[] = [];
  eventPatches: ReceivingEventPatch[] = [];
  appointmentPatches: AppointmentAdminPatch[] = [];
  checkIns: CheckInPayload[] = [];
  undos: string[] = [];
  receiptSeq = 0;
  /** Simula o 22023 do servidor (linhas recusadas). */
  invalidMessage: string | null = null;

  private fail(): { ok: false; kind: RemoteFailureKind; message: string } | null {
    return this.failWith ? { ok: false, kind: this.failWith, message: "falha simulada" } : null;
  }

  async listEvents(): Promise<RemoteResult<AdminEvent[]>> {
    return this.fail() ?? { ok: true, data: [...this.events.values()] };
  }

  async listAppointments(): Promise<RemoteResult<AdminAppointment[]>> {
    return this.fail() ?? { ok: true, data: [...this.appointments.values()] };
  }

  async insertEvent(payload: ReceivingEventPayload): Promise<RemoteResult<AdminEvent>> {
    const failure = this.fail();
    if (failure) return failure;
    this.inserted.push(payload);
    const event = adminEvent({ ...payload, id: `novo-${this.inserted.length}`, notes: payload.notes ?? null });
    this.events.set(event.id, event);
    return { ok: true, data: event };
  }

  async updateEvent(id: string, patch: ReceivingEventPatch): Promise<RemoteResult<AdminEvent | null>> {
    const failure = this.fail();
    if (failure) return failure;
    this.eventPatches.push(patch);
    const current = this.events.get(id);
    if (!current) return { ok: true, data: null };
    const updated = { ...current, ...patch } as AdminEvent;
    this.events.set(id, updated);
    return { ok: true, data: updated };
  }

  async updateAppointment(
    id: string,
    expectedStatus: AppointmentStatus,
    patch: AppointmentAdminPatch,
  ): Promise<RemoteResult<AdminAppointment | null>> {
    const failure = this.fail();
    if (failure) return failure;
    this.appointmentPatches.push(patch);
    const current = this.appointments.get(id);
    if (!current || current.status !== expectedStatus) return { ok: true, data: null };
    const updated = { ...current, ...patch } as AdminAppointment;
    // Trigger guard_appointment_update: carimba ao entrar em checked_in, limpa ao sair.
    if (updated.status === "checked_in" && current.status !== "checked_in") {
      updated.checked_in_at = NOW.toISOString();
      updated.checked_in_by = "operador";
    } else if (updated.status !== "checked_in") {
      updated.checked_in_at = null;
      updated.checked_in_by = null;
    }
    this.appointments.set(id, updated);
    return { ok: true, data: updated };
  }

  /** Imita a RPC check_in_appointment (trava, conflito, emissão, previsão intacta). */
  async checkIn(appointmentId: string, payload: CheckInPayload): Promise<RemoteResult<CheckInRpcResult>> {
    const failure = this.fail();
    if (failure) return failure;
    if (this.invalidMessage) return { ok: true, data: { ok: false, reason: "invalid", message: this.invalidMessage } };
    this.checkIns.push(payload);
    const current = this.appointments.get(appointmentId);
    if (!current) return { ok: true, data: { ok: false, reason: "not_found" } };
    if (current.status === "checked_in") {
      const name = current.receipts.find((r) => r.status === "valid")?.issued_by_name ?? "outro aparelho";
      return { ok: true, data: { ok: false, reason: "already_checked_in", checkedInByName: name, checkedInAt: current.checked_in_at } };
    }
    if (current.status !== "scheduled") return { ok: true, data: { ok: false, reason: "not_scheduled" } };
    this.receiptSeq += 1;
    const receiptNumber = `ARISBA-2026-${String(this.receiptSeq).padStart(6, "0")}`;
    this.appointments.set(appointmentId, {
      ...current,
      status: "checked_in",
      checked_in_at: NOW.toISOString(),
      checked_in_by: "operador",
      receipts: [
        ...current.receipts,
        adminReceipt({
          id: `r-${this.receiptSeq}`,
          receipt_number: receiptNumber,
          items: payload.lines,
          carrier_name: payload.carrierName,
          carrier_document: payload.carrierDocument,
          notes: payload.notes,
        }),
      ],
    });
    return { ok: true, data: { ok: true, receiptNumber } };
  }

  /** Imita a RPC undo_check_in. */
  async undoCheckIn(appointmentId: string): Promise<RemoteResult<UndoCheckInRpcResult>> {
    const failure = this.fail();
    if (failure) return failure;
    this.undos.push(appointmentId);
    const current = this.appointments.get(appointmentId);
    if (!current) return { ok: true, data: { ok: false, reason: "not_found" } };
    if (current.status !== "checked_in") return { ok: true, data: { ok: false, reason: "not_checked_in" } };
    const valid = current.receipts.find((r) => r.status === "valid");
    this.appointments.set(appointmentId, {
      ...current,
      status: "scheduled",
      checked_in_at: null,
      checked_in_by: null,
      receipts: current.receipts.map((r) =>
        r.status === "valid" ? { ...r, status: "cancelled", cancelled_at: NOW.toISOString(), cancelled_by_name: "Encarregado Teste" } : r,
      ),
    });
    return { ok: true, data: { ok: true, cancelledReceiptNumber: valid?.receipt_number ?? null } };
  }

  async getAppointment(appointmentId: string): Promise<RemoteResult<AdminAppointment | null>> {
    return this.fail() ?? { ok: true, data: this.appointments.get(appointmentId) ?? null };
  }
}

const LINES: CheckInInput["lines"] = [
  { group: "lavavel_nao_contaminada", material: "pead", volume: "1", quantity: 63 },
  { group: "nao_lavavel_contaminada", material: "plastico_flexivel", kg: 2 },
];

const RECEIVED_SIGNATURE = "M10 10 L80 60 L150 20 M200 40 L260 90";
const DELIVERED_SIGNATURE = "M30 150 L120 100 L210 160 L300 110";

function checkInInput(overrides: Partial<CheckInInput> = {}): CheckInInput {
  return {
    lines: LINES,
    carrierName: "",
    carrierDocument: "",
    notes: "",
    receivedSignature: RECEIVED_SIGNATURE,
    deliveredSignature: DELIVERED_SIGNATURE,
    ...overrides,
  };
}

function setup(role: StaffRole = "arisba_admin") {
  const remote = new FakeAdminRemote();
  const service = new AdminService(remote, { role, now: () => NOW });
  return { remote, service };
}

const validForm: EventFormValues = {
  ...EMPTY_EVENT_FORM,
  municipality: "  Itabuna ",
  locationName: "Parque de Exposições",
  address: "Av. Principal, s/n",
  eventDate: "2026-12-10",
  startTime: "08:00",
  endTime: "12:00",
  notes: "",
};

describe("AdminService — RIs", () => {
  it("cria RI válido com payload limpo (sem created_by, notas vazias = null)", async () => {
    const { remote, service } = setup();
    const result = await service.createEvent(validForm);
    expect(result.ok).toBe(true);
    expect(remote.inserted).toEqual([
      {
        municipality: "Itabuna",
        location_name: "Parque de Exposições",
        address: "Av. Principal, s/n",
        event_date: "2026-12-10",
        start_time: "08:00",
        end_time: "12:00",
        notes: null,
      },
    ]);
  });

  it("aceita RI para hoje e recusa data passada na criação", async () => {
    const { remote, service } = setup();
    expect((await service.createEvent({ ...validForm, eventDate: TODAY })).ok).toBe(true);
    const past = await service.createEvent({ ...validForm, eventDate: "2026-11-25" });
    expect(past).toEqual({ ok: false, message: ADMIN_MESSAGES.eventPast, fieldErrors: { eventDate: ADMIN_MESSAGES.eventPast } });
    expect(remote.inserted).toHaveLength(1);
  });

  it("valida campos com o schema do domínio (término após início, obrigatórios)", async () => {
    const { remote, service } = setup();
    const result = await service.createEvent({ ...validForm, locationName: "", startTime: "12:00", endTime: "08:00" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toBe(ADMIN_MESSAGES.invalidForm);
    expect(Object.keys(result.fieldErrors).sort()).toEqual(["endTime", "locationName"]);
    expect(remote.inserted).toHaveLength(0);
  });

  it("município e data vazios: mensagem de seletor, não de tamanho/formato", async () => {
    const { remote, service } = setup();
    const result = await service.createEvent({ ...validForm, municipality: "  ", eventDate: "" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.fieldErrors.municipality).toBe(ADMIN_MESSAGES.municipalityRequired);
    expect(result.fieldErrors.eventDate).toBe(ADMIN_MESSAGES.eventDateRequired);
    expect(remote.inserted).toHaveLength(0);
  });

  it("edição aceita horários HH:MM:SS vindos do banco", async () => {
    const { remote, service } = setup();
    const event = adminEvent({ start_time: "07:30:00", end_time: "11:00:00" });
    remote.events.set(event.id, event);
    const result = await service.updateEvent(event, { ...eventToFormValues(event), startTime: "07:30:00", notes: "Trazer EPI" });
    expect(result.ok).toBe(true);
    expect(remote.eventPatches[0]).toMatchObject({ start_time: "07:30", end_time: "11:00", notes: "Trazer EPI" });
  });

  it("edição de RI já passado sem mudar a data é permitida; mudar para o passado não", async () => {
    const { remote, service } = setup();
    const past = adminEvent({ event_date: "2026-11-20" });
    remote.events.set(past.id, past);
    expect((await service.updateEvent(past, { ...eventToFormValues(past), notes: "Encerrado" })).ok).toBe(true);
    const moved = await service.updateEvent(past, { ...eventToFormValues(past), eventDate: "2026-11-21" });
    expect(moved.ok).toBe(false);
    if (!moved.ok) expect(moved.fieldErrors.eventDate).toBe(ADMIN_MESSAGES.eventPast);
  });

  it("desativa e reativa sem apagar", async () => {
    const { remote, service } = setup();
    const event = adminEvent();
    remote.events.set(event.id, event);
    const off = await service.setEventActive(event, false);
    expect(off.ok && off.data.is_active).toBe(false);
    const on = await service.setEventActive(event, true);
    expect(on.ok && on.data.is_active).toBe(true);
    expect(remote.eventPatches).toEqual([{ is_active: false }, { is_active: true }]);
  });

  it("0 linhas (RLS/inexistente) vira erro explícito", async () => {
    const { service } = setup();
    const missing = adminEvent({ id: "nao-existe" });
    expect(await service.setEventActive(missing, false)).toEqual({ ok: false, message: ADMIN_MESSAGES.eventMissing, fieldErrors: {} });
    const updated = await service.updateEvent(missing, eventToFormValues(adminEvent()));
    expect(updated.ok === false && updated.message).toBe(ADMIN_MESSAGES.eventMissing);
  });

  it("falha do servidor: sem rede vs recusa", async () => {
    const { remote, service } = setup();
    remote.failWith = "retryable";
    const offline = await service.createEvent(validForm);
    expect(offline.ok === false && offline.message).toBe(ADMIN_MESSAGES.offline);
    remote.failWith = "rejected";
    const rejected = await service.createEvent(validForm);
    expect(rejected.ok === false && rejected.message).toBe(ADMIN_MESSAGES.rejected);
  });
});

describe("AdminService — agendamentos", () => {
  function withAppointment(overrides: Partial<AdminAppointment> = {}) {
    const ctx = setup();
    const appointment = adminAppointment(overrides);
    ctx.remote.appointments.set(appointment.id, appointment);
    return { ...ctx, appointment };
  }

  it("Check-in emite o Comprovante e devolve o número; a previsão do Produtor não muda", async () => {
    const { remote, service, appointment } = withAppointment();
    const result = await service.checkIn(appointment, checkInInput({ notes: "  2 a mais que o previsto " }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.receiptNumber).toBe("ARISBA-2026-000001");
    expect(result.data.appointment.status).toBe("checked_in");
    expect(result.data.appointment.receipts.map((r) => r.receipt_number)).toEqual(["ARISBA-2026-000001"]);
    expect(remote.checkIns).toEqual([
      {
        lines: LINES,
        carrierName: null,
        carrierDocument: null,
        notes: "2 a mais que o previsto",
        receivedSignature: RECEIVED_SIGNATURE,
        deliveredSignature: DELIVERED_SIGNATURE,
      },
    ]);
    // Nenhum UPDATE direto: previsão (vol_*) e notas do Produtor intactas.
    expect(remote.appointmentPatches).toEqual([]);
    const stored = remote.appointments.get(appointment.id);
    expect([stored?.vol_lavaveis, stored?.vol_nao_lavaveis, stored?.vol_tampas_secundarias, stored?.notes]).toEqual([10, 2, 1, null]);
  });

  it("exige as duas assinaturas (Recebido por e Devolvido por) antes de chamar o servidor", async () => {
    const { remote, service, appointment } = withAppointment();
    const noReceived = await service.checkIn(appointment, checkInInput({ receivedSignature: "" }));
    expect(noReceived).toMatchObject({ ok: false, fieldErrors: { receivedSignature: "Assine no quadro." } });
    const tinyDelivered = await service.checkIn(appointment, checkInInput({ deliveredSignature: "M30 40 L30 40" }));
    expect(tinyDelivered).toMatchObject({
      ok: false,
      fieldErrors: { deliveredSignature: "Assinatura muito pequena. Assine usando mais espaço do quadro." },
    });
    const both = await service.checkIn(appointment, checkInInput({ receivedSignature: "", deliveredSignature: "" }));
    expect(both.ok === false && Object.keys(both.fieldErrors).sort()).toEqual(["deliveredSignature", "receivedSignature"]);
    expect(remote.checkIns).toEqual([]);
  });

  it("Portador: nome e documento vão aparados; documento sem nome é recusado", async () => {
    const { remote, service, appointment } = withAppointment();
    const noName = await service.checkIn(appointment, checkInInput({ carrierDocument: "000.000.000-00" }));
    expect(noName).toMatchObject({ ok: false, fieldErrors: { carrier: ADMIN_MESSAGES.carrierNameRequired } });
    const ok = await service.checkIn(appointment, checkInInput({ carrierName: "  Fulano de Tal ", carrierDocument: " 12.345.678-9 " }));
    expect(ok.ok).toBe(true);
    expect(remote.checkIns[0]).toMatchObject({ carrierName: "Fulano de Tal", carrierDocument: "12.345.678-9" });
  });

  it("sem linhas, duplicada ou peso inválido: recusa antes de chamar o servidor", async () => {
    const { remote, service, appointment } = withAppointment();
    expect(await service.checkIn(appointment, checkInInput({ lines: [] }))).toMatchObject({
      ok: false,
      fieldErrors: { lines: "Adicione ao menos uma linha com o que chegou." },
    });
    const first = LINES[0];
    if (!first) throw new Error("fixture");
    expect((await service.checkIn(appointment, checkInInput({ lines: [first, first] }))).ok).toBe(false);
    expect(
      (await service.checkIn(appointment, checkInInput({ lines: [{ group: "nao_lavavel_contaminada", material: "papelao", kg: 1.234 }] }))).ok,
    ).toBe(false);
    expect(remote.checkIns).toEqual([]);
  });

  it("outro aparelho já fez o Check-in: 'já teve Check-in por <nome> em <hora>', nada gravado", async () => {
    const { remote, service, appointment } = withAppointment();
    remote.appointments.set(appointment.id, {
      ...appointment,
      status: "checked_in",
      checked_in_at: "2026-12-10T13:45:00Z",
      receipts: [adminReceipt({ issued_by_name: "Gerente Teste" })],
    });
    const result = await service.checkIn(appointment, checkInInput());
    expect(result).toEqual({ ok: false, message: alreadyCheckedInMessage("Gerente Teste", "2026-12-10T13:45:00Z"), fieldErrors: {} });
    expect(alreadyCheckedInMessage("Gerente Teste", "2026-12-10T13:45:00Z")).toBe(
      "Este agendamento já teve Check-in por Gerente Teste em 10/12/2026 10:45. Nada foi gravado: atualize a lista.",
    );
    expect(remote.appointments.get(appointment.id)?.receipts).toHaveLength(1);
  });

  it("servidor recusou as linhas (22023): mostra a mensagem dele no campo", async () => {
    const { remote, service, appointment } = withAppointment();
    remote.invalidMessage = "Linha inválida em laváveis não contaminadas.";
    const result = await service.checkIn(appointment, checkInInput());
    expect(result).toMatchObject({ ok: false, fieldErrors: { lines: "Linha inválida em laváveis não contaminadas." } });
  });

  it("sem internet: mensagem clara de que o Check-in precisa de conexão", async () => {
    const { remote, service, appointment } = withAppointment();
    remote.failWith = "retryable";
    const result = await service.checkIn(appointment, checkInInput());
    expect(result).toMatchObject({ ok: false, message: ADMIN_MESSAGES.checkInNoConnection });
  });

  it("Check-in só de agendamento Agendado", async () => {
    const { service, appointment } = withAppointment({ status: "cancelled" });
    const result = await service.checkIn(appointment, checkInInput());
    expect(result.ok === false && result.message).toBe(ADMIN_MESSAGES.notScheduled);
  });

  it("status mudou no servidor (cancelado por outro): aviso para atualizar", async () => {
    const { remote, service, appointment } = withAppointment();
    remote.appointments.set(appointment.id, { ...appointment, status: "cancelled" });
    const result = await service.checkIn(appointment, checkInInput());
    expect(result).toEqual({ ok: false, message: ADMIN_MESSAGES.appointmentChanged, fieldErrors: {} });
  });

  it("desfazer cancela o Comprovante (sem apagar); novo Check-in emite número novo", async () => {
    const { remote, service, appointment } = withAppointment();
    const first = await service.checkIn(appointment, checkInInput());
    if (!first.ok) throw new Error("check-in");

    const undo = await service.undoCheckIn(first.data.appointment);
    expect(undo.ok).toBe(true);
    if (!undo.ok) return;
    expect(undo.data.cancelledReceiptNumber).toBe("ARISBA-2026-000001");
    expect(undo.data.appointment.status).toBe("scheduled");
    expect(undo.data.appointment.receipts.map((r) => [r.receipt_number, r.status])).toEqual([["ARISBA-2026-000001", "cancelled"]]);

    const again = await service.checkIn(undo.data.appointment, checkInInput());
    expect(again.ok && again.data.receiptNumber).toBe("ARISBA-2026-000002");
    expect(remote.appointments.get(appointment.id)?.receipts.map((r) => r.status)).toEqual(["cancelled", "valid"]);
    expect(remote.appointmentPatches).toEqual([]);
  });

  it("desfazer recusa o que não está com Check-in (local e no servidor)", async () => {
    const { remote, service, appointment } = withAppointment();
    expect(await service.undoCheckIn(appointment)).toMatchObject({ ok: false, message: ADMIN_MESSAGES.notCheckedIn });
    expect(remote.undos).toEqual([]);
    const stale = { ...appointment, status: "checked_in" as const };
    expect(await service.undoCheckIn(stale)).toMatchObject({ ok: false, message: ADMIN_MESSAGES.appointmentChanged });
  });

  it("se a releitura falhar depois da RPC, aplica o resultado localmente", async () => {
    const { remote, service, appointment } = withAppointment();
    remote.getAppointment = async () => ({ ok: false, kind: "retryable", message: "x" });
    const result = await service.checkIn(appointment, checkInInput());
    expect(result.ok && result.data.appointment.status).toBe("checked_in");
  });

  it("cancela agendado; não cancela entregue", async () => {
    const { service, appointment } = withAppointment();
    const result = await service.cancelAppointment(appointment);
    expect(result.ok && result.data.status).toBe("cancelled");
    const delivered = await service.cancelAppointment(adminAppointment({ status: "checked_in" }));
    expect(delivered.ok === false && delivered.message).toBe(ADMIN_MESSAGES.notScheduled);
  });

  it("cancelar com status mudado no servidor: 0 linhas vira aviso para atualizar", async () => {
    const { remote, service, appointment } = withAppointment();
    remote.appointments.set(appointment.id, { ...appointment, status: "checked_in" });
    const result = await service.cancelAppointment(appointment);
    expect(result).toEqual({ ok: false, message: ADMIN_MESSAGES.appointmentChanged, fieldErrors: {} });
  });

  it("falha de rede ao cancelar", async () => {
    const { remote, service, appointment } = withAppointment();
    remote.failWith = "retryable";
    const result = await service.cancelAppointment(appointment);
    expect(result.ok === false && result.message).toBe(ADMIN_MESSAGES.offline);
  });
});

describe("AdminService — Operador ARISBA (sem ações do Gestor)", () => {
  function setupOperator() {
    const ctx = setup("arisba_operator");
    const event = adminEvent({ id: "ri-1", event_date: "2026-12-10" });
    ctx.remote.events.set(event.id, event);
    const appointment = adminAppointment({ id: "ag-1", status: "scheduled" });
    ctx.remote.appointments.set(appointment.id, appointment);
    return { ...ctx, event, appointment };
  }

  it("permissões: sem RIs, planilha nem cancelamento; Gestor tem tudo", () => {
    expect(setup("arisba_operator").service.permissions).toEqual({
      manageEvents: false,
      exportSpreadsheet: false,
      cancelAppointments: false,
    });
    expect(setup("arisba_admin").service.permissions).toEqual({ manageEvents: true, exportSpreadsheet: true, cancelAppointments: true });
  });

  it("não cancela Agendamento — e nem chega a chamar o servidor", async () => {
    const { remote, service, appointment } = setupOperator();
    expect(await service.cancelAppointment(appointment)).toEqual({
      ok: false,
      message: ADMIN_MESSAGES.managerOnly,
      fieldErrors: {},
    });
    expect(remote.appointmentPatches).toEqual([]);
    expect(remote.appointments.get(appointment.id)?.status).toBe("scheduled");
  });

  it("não cria, não edita, não desativa nem reativa RI — e nem chega a chamar o servidor", async () => {
    const { remote, service, event } = setupOperator();

    for (const result of [
      await service.createEvent(validForm),
      await service.updateEvent(event, eventToFormValues(event)),
      await service.setEventActive(event, false),
      await service.setEventActive({ ...event, is_active: false }, true),
    ]) {
      expect(result).toEqual({ ok: false, message: ADMIN_MESSAGES.managerOnly, fieldErrors: {} });
    }
    expect(remote.inserted).toEqual([]);
    expect(remote.eventPatches).toEqual([]);
  });

  it("não exporta a planilha; Gestor exporta .xlsx (e lista vazia é recusada)", () => {
    const { service, appointment } = setupOperator();
    expect(service.exportAppointmentsXlsx([appointment])).toEqual({
      ok: false,
      message: ADMIN_MESSAGES.managerOnly,
      fieldErrors: {},
    });

    const manager = setup("arisba_admin").service;
    const exported = manager.exportAppointmentsXlsx([appointment]);
    expect(exported.ok).toBe(true);
    if (exported.ok) {
      // Assinatura de zip (PK): o .xlsx é um pacote zip.
      expect([...exported.data.content.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
      expect(exported.data.filename).toBe(`arisba-agendamentos-${TODAY}.xlsx`);
    }
    expect(manager.exportAppointmentsXlsx([])).toEqual({ ok: false, message: ADMIN_MESSAGES.nothingToExport, fieldErrors: {} });
  });

  it("carrega tudo, faz e desfaz Check-in como o Gestor", async () => {
    const { remote, service, appointment } = setupOperator();

    const loaded = await service.load();
    expect(loaded.ok && loaded.data.appointments.map((a) => a.id)).toEqual(["ag-1"]);

    const checked = await service.checkIn(appointment, checkInInput());
    expect(checked.ok && checked.data.appointment.status).toBe("checked_in");

    const undone = checked.ok ? await service.undoCheckIn(checked.data.appointment) : checked;
    expect(undone.ok && undone.data.appointment.status).toBe("scheduled");
    expect(remote.checkIns).toHaveLength(1);
    expect(remote.undos).toEqual(["ag-1"]);
  });
});

describe("AdminService.load", () => {
  it("carrega RIs e agendamentos; qualquer falha vira mensagem", async () => {
    const { remote, service } = setup();
    remote.events.set("e", adminEvent({ id: "e" }));
    const loaded = await service.load();
    expect(loaded.ok && loaded.data.events).toHaveLength(1);
    remote.failWith = "retryable";
    expect(await service.load()).toEqual({ ok: false, message: ADMIN_MESSAGES.offline, fieldErrors: {} });
  });

});
