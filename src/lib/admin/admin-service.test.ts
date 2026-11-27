import { describe, expect, it } from "vitest";
import type { StaffRole } from "@/domain/types";
import type { RemoteFailureKind, RemoteResult } from "@/lib/offline/nfe-repository";
import { adminAppointment, adminEvent } from "./admin-fixtures.test-helpers";
import type {
  AdminRemoteRepository,
  AppointmentAdminPatch,
  ReceivingEventPatch,
  ReceivingEventPayload,
} from "./admin-repository";
import { ADMIN_MESSAGES, AdminService, parseVolumeInput } from "./admin-service";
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

  it("check-in grava volumes reais e notas; o banco carimba data e operador", async () => {
    const { remote, service, appointment } = withAppointment();
    const result = await service.checkIn(appointment, {
      volumes: { lavaveis: 12, nao_lavaveis: 0, tampas_secundarias: 3 },
      notes: "  2 a mais que o previsto ",
    });
    expect(result.ok).toBe(true);
    expect(remote.appointmentPatches).toEqual([
      { status: "checked_in", vol_lavaveis: 12, vol_nao_lavaveis: 0, vol_tampas_secundarias: 3, notes: "2 a mais que o previsto" },
    ]);
    expect(remote.appointmentPatches[0]).not.toHaveProperty("user_id");
    expect(remote.appointmentPatches[0]).not.toHaveProperty("checked_in_at");
    if (result.ok) expect(result.data.checked_in_at).toBe(NOW.toISOString());
  });

  it("bloqueia volume total zero e valores não inteiros", async () => {
    const { remote, service, appointment } = withAppointment();
    const zero = await service.checkIn(appointment, { volumes: { lavaveis: 0, nao_lavaveis: 0, tampas_secundarias: 0 }, notes: "" });
    expect(zero.ok === false && zero.fieldErrors.volumes).toBe("Informe ao menos uma embalagem.");
    const fraction = await service.checkIn(appointment, { volumes: { lavaveis: 1.5, nao_lavaveis: 0, tampas_secundarias: 0 }, notes: "" });
    expect(fraction.ok === false && fraction.fieldErrors.volumes).toBe(ADMIN_MESSAGES.volumeInteger);
    const typed = await service.checkIn(appointment, {
      volumes: { lavaveis: parseVolumeInput("abc"), nao_lavaveis: 0, tampas_secundarias: 0 },
      notes: "",
    });
    expect(typed.ok).toBe(false);
    expect(remote.appointmentPatches).toHaveLength(0);
  });

  it("check-in só de agendamento Agendado", async () => {
    const { service, appointment } = withAppointment({ status: "cancelled" });
    const result = await service.checkIn(appointment, { volumes: { lavaveis: 1, nao_lavaveis: 0, tampas_secundarias: 0 }, notes: "" });
    expect(result.ok === false && result.message).toBe(ADMIN_MESSAGES.notScheduled);
  });

  it("desfaz check-in: volta a Agendado e o carimbo é limpo", async () => {
    const { remote, service, appointment } = withAppointment({ status: "checked_in", checked_in_at: "2026-12-10T13:00:00Z", checked_in_by: "op" });
    const result = await service.undoCheckIn(appointment);
    expect(result.ok).toBe(true);
    expect(remote.appointmentPatches).toEqual([{ status: "scheduled" }]);
    if (result.ok) expect([result.data.status, result.data.checked_in_at, result.data.checked_in_by]).toEqual(["scheduled", null, null]);
    expect((await service.undoCheckIn(adminAppointment())).ok === false).toBe(true);
  });

  it("cancela agendado; não cancela entregue", async () => {
    const { service, appointment } = withAppointment();
    const result = await service.cancelAppointment(appointment);
    expect(result.ok && result.data.status).toBe("cancelled");
    const delivered = await service.cancelAppointment(adminAppointment({ status: "checked_in" }));
    expect(delivered.ok === false && delivered.message).toBe(ADMIN_MESSAGES.notScheduled);
  });

  it("status mudou no servidor (outro operador): 0 linhas vira aviso para atualizar", async () => {
    const { remote, service, appointment } = withAppointment();
    remote.appointments.set(appointment.id, { ...appointment, status: "cancelled" });
    const result = await service.checkIn(appointment, { volumes: { lavaveis: 1, nao_lavaveis: 0, tampas_secundarias: 0 }, notes: "" });
    expect(result).toEqual({ ok: false, message: ADMIN_MESSAGES.appointmentChanged, fieldErrors: {} });
  });

  it("falha de rede no check-in", async () => {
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

    const checked = await service.checkIn(appointment, {
      volumes: { lavaveis: 3, nao_lavaveis: 1, tampas_secundarias: 0 },
      notes: "",
    });
    expect(checked.ok && checked.data.status).toBe("checked_in");

    const undone = checked.ok ? await service.undoCheckIn(checked.data) : checked;
    expect(undone.ok && undone.data.status).toBe("scheduled");
    expect(remote.appointmentPatches.map((p) => p.status)).toEqual(["checked_in", "scheduled"]);
  });
});

describe("AdminService.load e parseVolumeInput", () => {
  it("carrega RIs e agendamentos; qualquer falha vira mensagem", async () => {
    const { remote, service } = setup();
    remote.events.set("e", adminEvent({ id: "e" }));
    const loaded = await service.load();
    expect(loaded.ok && loaded.data.events).toHaveLength(1);
    remote.failWith = "retryable";
    expect(await service.load()).toEqual({ ok: false, message: ADMIN_MESSAGES.offline, fieldErrors: {} });
  });

  it("campo vazio = 0; só dígitos", () => {
    expect(parseVolumeInput("")).toBe(0);
    expect(parseVolumeInput(" 12 ")).toBe(12);
    expect(parseVolumeInput("-1")).toBeNaN();
    expect(parseVolumeInput("1,5")).toBeNaN();
  });
});
