import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import type { Tables } from "@/lib/database.types";
import { clearOfflineDb, getLocalAppointment, type LocalAppointment } from "@/lib/offline/db";
import type { RemoteFailureKind, RemoteResult } from "@/lib/offline/nfe-repository";
import type { AgendaProfile, AgendaRemoteRepository, AppointmentInsertPayload } from "./agenda-repository";
import { AGENDA_MESSAGES, AgendaService } from "./agenda-service";
import type { FixedUnitInfo } from "./fixed-unit";

const USER = "00000000-0000-4000-8000-0000000000aa";
const NOW = new Date("2026-11-25T15:00:00Z"); // quarta, 12:00 na Bahia
const TODAY = "2026-11-25";
const EVENT_ID = "3f2b8c1e-9a4d-4e6b-8c2a-1d5e7f9a0b3c";
const OTHER_EVENT_ID = "6a1d2c3b-4e5f-4a7b-9c8d-0e1f2a3b4c5d";

const VOLUMES = { lavaveis: 10, nao_lavaveis: 2, tampas_secundarias: 1 };

function event(overrides: Partial<Tables<"receiving_events">> = {}): Tables<"receiving_events"> {
  return {
    id: EVENT_ID,
    municipality: "Itabuna",
    location_name: "Parque de Exposições",
    address: "Av. Principal, s/n",
    event_date: "2026-12-10",
    start_time: "08:00:00",
    end_time: "12:00:00",
    notes: null,
    is_active: true,
    created_by: null,
    created_at: "x",
    updated_at: "x",
    ...overrides,
  };
}

/** Servidor em memória que imita RLS (RI ativo + data igual) e o cancelamento. */
class FakeAgendaRemote implements AgendaRemoteRepository {
  events: Tables<"receiving_events">[] = [event()];
  appointments = new Map<string, LocalAppointment>();
  municipality: string | null = "Itabuna";
  /** CPF de teste gerado pela regra (não é de ninguém). */
  cpfCnpj: string | null = "52998224725";
  failure: RemoteFailureKind | null = null;
  inserts: AppointmentInsertPayload[] = [];
  savedCpfCnpj: string[] = [];

  private fail(): { ok: false; kind: RemoteFailureKind; message: string } | null {
    return this.failure ? { ok: false, kind: this.failure, message: this.failure } : null;
  }

  async listUpcomingEvents(fromDate: string): Promise<RemoteResult<Tables<"receiving_events">[]>> {
    return this.fail() ?? { ok: true, data: this.events.filter((e) => e.is_active && e.event_date >= fromDate) };
  }

  async listMyAppointments(userId: string): Promise<RemoteResult<LocalAppointment[]>> {
    return this.fail() ?? { ok: true, data: [...this.appointments.values()].filter((a) => a.user_id === userId) };
  }

  async insertAppointment(payload: AppointmentInsertPayload): Promise<RemoteResult<LocalAppointment>> {
    this.inserts.push(payload);
    const failure = this.fail();
    if (failure) return failure;
    const ev = this.events.find((e) => e.id === payload.receiving_event_id) ?? null;
    // Policy appointments_insert_own: exige CPF/CNPJ no perfil e RI ativo na data.
    if (
      this.cpfCnpj === null ||
      (payload.destination_type === "receiving_event" && (!ev?.is_active || ev.event_date !== payload.scheduled_date))
    ) {
      return { ok: false, kind: "rejected", message: "new row violates row-level security policy" };
    }
    const row: LocalAppointment = {
      id: payload.id ?? "",
      user_id: payload.user_id,
      destination_type: payload.destination_type,
      receiving_event_id: payload.receiving_event_id ?? null,
      scheduled_date: payload.scheduled_date,
      vol_lavaveis: payload.vol_lavaveis ?? 0,
      vol_nao_lavaveis: payload.vol_nao_lavaveis ?? 0,
      vol_tampas_secundarias: payload.vol_tampas_secundarias ?? 0,
      status: "scheduled",
      checked_in_at: null,
      checked_in_by: null,
      notes: payload.notes ?? null,
      created_at: "server",
      updated_at: "server",
      event: ev
        ? {
            municipality: ev.municipality,
            location_name: ev.location_name,
            address: ev.address,
            event_date: ev.event_date,
            start_time: ev.start_time,
            end_time: ev.end_time,
          }
        : null,
    };
    this.appointments.set(row.id, row);
    return { ok: true, data: row };
  }

  async cancelAppointment(id: string): Promise<RemoteResult<LocalAppointment | null>> {
    const failure = this.fail();
    if (failure) return failure;
    const row = this.appointments.get(id);
    if (!row || row.status !== "scheduled") return { ok: true, data: null };
    const updated = { ...row, status: "cancelled" as const };
    this.appointments.set(id, updated);
    return { ok: true, data: updated };
  }

  async getMyProfile(): Promise<RemoteResult<AgendaProfile>> {
    return this.fail() ?? { ok: true, data: { municipality: this.municipality, hasCpfCnpj: this.cpfCnpj !== null } };
  }

  async saveMyCpfCnpj(_userId: string, digits: string): Promise<RemoteResult<boolean>> {
    const failure = this.fail();
    if (failure) return failure;
    this.savedCpfCnpj.push(digits);
    this.cpfCnpj = digits;
    return { ok: true, data: true };
  }
}

let remote: FakeAgendaRemote;
let service: AgendaService;

beforeEach(async () => {
  await clearOfflineDb();
  remote = new FakeAgendaRemote();
  service = new AgendaService(remote, { now: () => NOW });
});

const eventInput = (overrides: Record<string, unknown> = {}) => ({
  destination: { type: "receiving_event" as const, receivingEventId: EVENT_ID },
  scheduledDate: "2026-12-10",
  volumes: VOLUMES,
  ...overrides,
});

describe("refresh e leitura offline", () => {
  it("guarda RIs, agendamentos e município; depois lê sem rede", async () => {
    remote.events.push(event({ id: OTHER_EVENT_ID, event_date: "2026-12-01", municipality: "Ilhéus" }));
    expect(await service.refresh(USER)).toEqual({ ok: true, offline: false });

    remote.failure = "retryable"; // sem rede daqui em diante
    expect(await service.refresh(USER)).toEqual({ ok: false, offline: true });
    expect((await service.listUpcomingEvents()).map((e) => e.id)).toEqual([OTHER_EVENT_ID, EVENT_ID]);
    expect(await service.preferredMunicipality()).toBe("Itabuna");
  });

  it("não lista RIs passados que ficaram no cache", async () => {
    remote.events = [event({ id: "past", event_date: "2026-11-20" }), event()];
    // simula um cache antigo: o servidor filtra por data, então grava direto pelo refresh de ontem
    const yesterday = new AgendaService(remote, { now: () => new Date("2026-11-19T15:00:00Z") });
    await yesterday.refresh(USER);
    expect((await service.listUpcomingEvents()).map((e) => e.id)).toEqual([EVENT_ID]);
  });
});

describe("createAppointment", () => {
  beforeEach(async () => {
    await service.refresh(USER);
  });

  it("agenda em RI na data do RI e guarda no aparelho", async () => {
    const result = await service.createAppointment(USER, eventInput({ notes: "Chego cedo" }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data).toMatchObject({
      status: "scheduled",
      destination_type: "receiving_event",
      receiving_event_id: EVENT_ID,
      scheduled_date: "2026-12-10",
      vol_lavaveis: 10,
      notes: "Chego cedo",
    });
    expect(result.data.event?.location_name).toBe("Parque de Exposições");
    expect(await getLocalAppointment(result.data.id)).toEqual(result.data);
    expect(remote.inserts[0]).not.toHaveProperty("status");
    expect(remote.inserts[0]?.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("rejeita data diferente da do RI sem chamar o servidor", async () => {
    const result = await service.createAppointment(USER, eventInput({ scheduledDate: "2026-12-11" }));
    expect(result).toMatchObject({ ok: false, fieldErrors: { scheduledDate: expect.any(String) } });
    expect(remote.inserts).toEqual([]);
  });

  it("rejeita volumes zerados", async () => {
    const result = await service.createAppointment(
      USER,
      eventInput({ volumes: { lavaveis: 0, nao_lavaveis: 0, tampas_secundarias: 0 } }),
    );
    expect(result).toMatchObject({ ok: false, fieldErrors: { volumes: expect.any(String) } });
    expect(remote.inserts).toEqual([]);
  });

  it("rejeita RI desconhecido/indisponível", async () => {
    const result = await service.createAppointment(
      USER,
      eventInput({ destination: { type: "receiving_event", receivingEventId: OTHER_EVENT_ID } }),
    );
    expect(result).toMatchObject({ ok: false, message: AGENDA_MESSAGES.unavailable });
  });

  it("impede segundo agendamento ativo no mesmo RI", async () => {
    expect((await service.createAppointment(USER, eventInput())).ok).toBe(true);
    expect(await service.createAppointment(USER, eventInput())).toMatchObject({
      ok: false,
      message: AGENDA_MESSAGES.duplicate,
    });
  });

  it("RLS recusou (RI desativado no servidor depois do cache) → mensagem de indisponível", async () => {
    remote.events[0] = event({ is_active: false });
    const result = await service.createAppointment(USER, eventInput());
    expect(result).toMatchObject({ ok: false, message: AGENDA_MESSAGES.unavailable });
  });

  it("sem rede → mensagem clara, nada gravado", async () => {
    remote.failure = "retryable";
    const result = await service.createAppointment(USER, eventInput());
    expect(result).toMatchObject({ ok: false, message: AGENDA_MESSAGES.offline });
    expect(await service.listMyAppointments(USER)).toEqual([]);
  });

  it("Unidade Fixa: aceita hoje/futuro e rejeita passado", async () => {
    const fixed = { destination: { type: "fixed_unit" as const }, volumes: VOLUMES };
    expect((await service.createAppointment(USER, { ...fixed, scheduledDate: TODAY })).ok).toBe(true);
    expect(await service.createAppointment(USER, { ...fixed, scheduledDate: "2026-11-24" })).toMatchObject({
      ok: false,
      fieldErrors: { scheduledDate: expect.any(String) },
    });
  });

  it("Unidade Fixa: respeita os dias de funcionamento configurados", async () => {
    const weekdaysOnly: FixedUnitInfo = {
      name: "Unidade Fixa",
      organization: "ARISBA",
      municipality: "X",
      address: "Y",
      openingHours: "Seg a sex",
      openWeekdays: [1, 2, 3, 4, 5],
      phone: null,
      email: null,
    };
    const configured = new AgendaService(remote, { now: () => NOW, fixedUnit: weekdaysOnly });
    const saturday = await configured.createAppointment(USER, {
      destination: { type: "fixed_unit" },
      scheduledDate: "2026-11-28",
      volumes: VOLUMES,
    });
    expect(saturday).toMatchObject({ ok: false, fieldErrors: { scheduledDate: expect.stringMatching(/Unidade Fixa/) } });
  });
});

describe("CPF/CNPJ no primeiro Agendamento", () => {
  beforeEach(async () => {
    remote.cpfCnpj = null;
    await service.refresh(USER);
  });

  it("perfil sem CPF/CNPJ: pede o campo e não chama o servidor", async () => {
    expect(await service.needsCpfCnpj()).toBe(true);
    const result = await service.createAppointment(USER, eventInput());
    expect(result).toMatchObject({
      ok: false,
      message: AGENDA_MESSAGES.cpfCnpjRequired,
      fieldErrors: { cpfCnpj: expect.any(String) },
    });
    expect(remote.inserts).toEqual([]);
    expect(remote.savedCpfCnpj).toEqual([]);
  });

  it("dígito errado: mensagem clara, offline, nada enviado", async () => {
    const result = await service.createAppointment(USER, eventInput(), { kind: "cpf", value: "529.982.247-24" });
    expect(result).toMatchObject({ ok: false, fieldErrors: { cpfCnpj: expect.stringMatching(/algum número está errado/) } });
    expect(remote.savedCpfCnpj).toEqual([]);
    expect(remote.inserts).toEqual([]);
  });

  it("com máscara: salva só os dígitos no perfil, agenda e não pede de novo", async () => {
    const first = await service.createAppointment(USER, eventInput(), { kind: "cpf", value: "529.982.247-25" });
    expect(first.ok).toBe(true);
    expect(remote.savedCpfCnpj).toEqual(["52998224725"]);
    expect(await service.needsCpfCnpj()).toBe(false);

    const second = await service.createAppointment(USER, {
      destination: { type: "fixed_unit" },
      scheduledDate: TODAY,
      volumes: VOLUMES,
    });
    expect(second.ok).toBe(true);
    expect(remote.savedCpfCnpj).toHaveLength(1);
  });

  it("CNPJ também vale", async () => {
    expect((await service.createAppointment(USER, eventInput(), { kind: "cnpj", value: "11.222.333/0001-81" })).ok).toBe(true);
    expect(remote.savedCpfCnpj).toEqual(["11222333000181"]);
  });

  it("formulário inválido não salva o CPF/CNPJ antes da hora", async () => {
    const result = await service.createAppointment(USER, eventInput({ scheduledDate: "2026-12-11" }), { kind: "cpf", value: "52998224725" });
    expect(result).toMatchObject({ ok: false, fieldErrors: { scheduledDate: expect.any(String) } });
    expect(remote.savedCpfCnpj).toEqual([]);
  });

  it("sem rede ao salvar o CPF/CNPJ: mensagem de conexão e nada agendado", async () => {
    remote.failure = "retryable";
    const result = await service.createAppointment(USER, eventInput(), { kind: "cpf", value: "52998224725" });
    expect(result).toMatchObject({ ok: false, message: AGENDA_MESSAGES.offline });
    expect(remote.inserts).toEqual([]);
  });

  it("aparelho achava que tinha CPF/CNPJ, mas o banco recusou: volta a pedir", async () => {
    remote.cpfCnpj = "52998224725";
    await service.refresh(USER);
    expect(await service.needsCpfCnpj()).toBe(false);

    remote.cpfCnpj = null; // apagado em outro aparelho
    const result = await service.createAppointment(USER, eventInput());
    expect(result).toMatchObject({ ok: false, message: AGENDA_MESSAGES.cpfCnpjRequired, fieldErrors: { cpfCnpj: expect.any(String) } });
    expect(await service.needsCpfCnpj()).toBe(true);
  });

  it("opção escolhida manda no tamanho: CNPJ digitado com CPF marcado é recusado", async () => {
    const result = await service.createAppointment(USER, eventInput(), { kind: "cpf", value: "11.222.333/0001-81" });
    expect(result).toMatchObject({ ok: false, fieldErrors: { cpfCnpj: expect.stringMatching(/escolha CNPJ/) } });
    expect(remote.savedCpfCnpj).toEqual([]);
  });

  it("nunca sincronizou o perfil: pede por segurança", async () => {
    await clearOfflineDb();
    expect(await service.needsCpfCnpj()).toBe(true);
  });
});

describe("cancelAppointment", () => {
  it("cancela agendamento ainda agendado e atualiza o aparelho", async () => {
    await service.refresh(USER);
    const created = await service.createAppointment(USER, eventInput());
    if (!created.ok) throw new Error("falhou ao criar");

    const cancelled = await service.cancelAppointment(created.data.id);
    expect(cancelled).toMatchObject({ ok: true, data: { status: "cancelled" } });
    expect((await getLocalAppointment(created.data.id))?.status).toBe("cancelled");

    // Depois de cancelado, pode agendar de novo no mesmo RI.
    expect((await service.createAppointment(USER, eventInput())).ok).toBe(true);
  });

  it("não cancela o que já foi entregue ou cancelado", async () => {
    await service.refresh(USER);
    const created = await service.createAppointment(USER, eventInput());
    if (!created.ok) throw new Error("falhou ao criar");
    remote.appointments.set(created.data.id, { ...created.data, status: "checked_in" });

    expect(await service.cancelAppointment(created.data.id)).toMatchObject({
      ok: false,
      message: AGENDA_MESSAGES.alreadyChanged,
    });
    expect(await service.cancelAppointment("inexistente")).toMatchObject({ ok: false });
  });

  it("sem rede não altera o estado local", async () => {
    await service.refresh(USER);
    const created = await service.createAppointment(USER, eventInput());
    if (!created.ok) throw new Error("falhou ao criar");
    remote.failure = "retryable";
    expect(await service.cancelAppointment(created.data.id)).toMatchObject({ ok: false, message: AGENDA_MESSAGES.offline });
    expect((await getLocalAppointment(created.data.id))?.status).toBe("scheduled");
  });
});
