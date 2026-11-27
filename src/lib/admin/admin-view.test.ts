import { describe, expect, it } from "vitest";
import { BAHIA_MUNICIPALITIES } from "@/domain/bahia-municipalities";
import {
  EVENT_ITABUNA,
  EVENT_UNA,
  adminAppointment,
  adminEvent,
  adminReceipt,
  fixedUnitAppointment,
} from "./admin-fixtures.test-helpers";
import {
  EMPTY_FILTERS,
  destinationFilterValue,
  destinationOf,
  eventLoads,
  eventToFormValues,
  filterAppointments,
  filterEvents,
  findMunicipality,
  formatBahiaDateTime,
  formatPhoneBR,
  formatTimeRange,
  hasActiveFilters,
  municipalityKey,
  municipalityOptions,
  parseDestinationFilter,
  scheduledAffectedByDateChange,
  searchMunicipalities,
  sortAppointments,
  summarizeAppointments,
  type AppointmentFilters,
} from "./admin-view";

const una = {
  id: EVENT_UNA,
  municipality: "Una",
  location_name: "Sindicato Rural",
  address: "Rua A, 10",
  event_date: "2026-12-15",
  start_time: "07:30:00",
  end_time: "11:00:00",
  is_active: true,
};

const itabunaScheduled = adminAppointment({ id: "a-itabuna-1" });
const itabunaCheckedIn = adminAppointment({
  id: "a-itabuna-2",
  status: "checked_in",
  checked_in_at: "2026-12-10T13:45:00Z",
  vol_lavaveis: 5,
  vol_nao_lavaveis: 0,
  vol_tampas_secundarias: 3,
});
const itabunaCancelled = adminAppointment({ id: "a-itabuna-3", status: "cancelled", vol_lavaveis: 100 });
const unaScheduled = adminAppointment({
  id: "a-una",
  receiving_event_id: EVENT_UNA,
  scheduled_date: "2026-12-15",
  event: una,
  producer: { id: "p2", name: "Ana Souza", municipality: "Una", property_name: null, phone: null, cpf_cnpj: null },
});
const fixedFromUna = fixedUnitAppointment({
  id: "a-fixa",
  scheduled_date: "2026-12-02",
  producer: { id: "p3", name: "Carlos Lima", municipality: "Una", property_name: null, phone: "7332311234", cpf_cnpj: null },
});
const fixedFromIlheus = fixedUnitAppointment({
  id: "a-fixa-ilheus",
  scheduled_date: "2026-12-03",
  producer: { id: "p4", name: "Bia Ramos", municipality: "Ilhéus", property_name: null, phone: null, cpf_cnpj: null },
});

const all = [itabunaScheduled, itabunaCheckedIn, itabunaCancelled, unaScheduled, fixedFromUna, fixedFromIlheus];

const ids = (list: readonly { id: string }[]) => list.map((item) => item.id).sort();

describe("busca pelo Número do Comprovante", () => {
  const comValido = adminAppointment({
    id: "c-valido",
    status: "checked_in",
    receipts: [adminReceipt({ receipt_number: "ARISBA-2026-001542" })],
  });
  const comCancelado = adminAppointment({
    id: "c-cancelado",
    receipts: [adminReceipt({ receipt_number: "ARISBA-2026-000007", status: "cancelled", cancelled_at: "2026-12-10T14:00:00Z" })],
  });
  const semComprovante = adminAppointment({ id: "sem" });
  const all = [comValido, comCancelado, semComprovante];
  const search = (receipt: string) => filterAppointments(all, { ...EMPTY_FILTERS, receipt }).map((a) => a.id);

  it("acha pelo número inteiro ou só pelo final, com ou sem zeros e traços", () => {
    expect(search("ARISBA-2026-001542")).toEqual(["c-valido"]);
    expect(search("arisba 2026 001542")).toEqual(["c-valido"]);
    expect(search("1542")).toEqual(["c-valido"]);
    expect(search("001542")).toEqual(["c-valido"]);
  });

  it("acha também Comprovante cancelado (histórico)", () => {
    expect(search("7")).toEqual(["c-cancelado"]);
  });

  it("busca vazia não filtra; número que não existe não acha nada", () => {
    expect(search("")).toEqual(["c-valido", "c-cancelado", "sem"]);
    expect(search("  ")).toEqual(["c-valido", "c-cancelado", "sem"]);
    expect(search("999999")).toEqual([]);
  });

  it("conta como filtro ativo", () => {
    expect(hasActiveFilters({ ...EMPTY_FILTERS, receipt: "1542" })).toBe(true);
    expect(hasActiveFilters({ ...EMPTY_FILTERS, receipt: " " })).toBe(false);
  });
});

describe("filterAppointments", () => {
  const filters = (overrides: Partial<AppointmentFilters>): AppointmentFilters => ({ ...EMPTY_FILTERS, ...overrides });

  it("sem filtro devolve tudo", () => {
    expect(filterAppointments(all, EMPTY_FILTERS)).toHaveLength(all.length);
    expect(hasActiveFilters(EMPTY_FILTERS)).toBe(false);
  });

  it("destino: Unidade Fixa, todos os RIs e RI específico", () => {
    expect(ids(filterAppointments(all, filters({ destination: { kind: "fixed_unit" } })))).toEqual(["a-fixa", "a-fixa-ilheus"]);
    expect(filterAppointments(all, filters({ destination: { kind: "events" } }))).toHaveLength(4);
    expect(ids(filterAppointments(all, filters({ destination: { kind: "event", eventId: EVENT_UNA } })))).toEqual(["a-una"]);
  });

  it("município ignora acento, caixa e sufixo -BA, e considera destino ou produtor", () => {
    // "ilheus" pega a Unidade Fixa (Ilhéus-BA) dos dois produtores e a produtora de Ilhéus.
    expect(ids(filterAppointments(all, filters({ municipality: "ILHEUS" })))).toEqual(["a-fixa", "a-fixa-ilheus"]);
    // "Una" pega o RI de Una e o produtor de Una que entrega na Unidade Fixa.
    expect(ids(filterAppointments(all, filters({ municipality: "una" })))).toEqual(["a-fixa", "a-una"]);
  });

  it("status e intervalo de datas (inclusive)", () => {
    expect(ids(filterAppointments(all, filters({ status: "checked_in" })))).toEqual(["a-itabuna-2"]);
    expect(ids(filterAppointments(all, filters({ from: "2026-12-03", to: "2026-12-10" })))).toEqual([
      "a-fixa-ilheus",
      "a-itabuna-1",
      "a-itabuna-2",
      "a-itabuna-3",
    ]);
  });

  it("filtros combinados", () => {
    const result = filterAppointments(
      all,
      filters({ destination: { kind: "event", eventId: EVENT_ITABUNA }, municipality: "Itabuna", status: "scheduled", to: "2026-12-31" }),
    );
    expect(ids(result)).toEqual(["a-itabuna-1"]);
  });

  it("valor do <select> de destino ida e volta", () => {
    for (const filter of [{ kind: "all" }, { kind: "fixed_unit" }, { kind: "events" }, { kind: "event", eventId: EVENT_UNA }] as const) {
      expect(parseDestinationFilter(destinationFilterValue(filter))).toEqual(filter);
    }
    expect(parseDestinationFilter("event:")).toEqual({ kind: "all" });
    expect(parseDestinationFilter("lixo")).toEqual({ kind: "all" });
  });
});

describe("summarizeAppointments e eventLoads", () => {
  it("conta por status e soma volumes sem os cancelados", () => {
    const summary = summarizeAppointments([itabunaScheduled, itabunaCheckedIn, itabunaCancelled]);
    expect(summary.counts).toEqual({ scheduled: 1, checked_in: 1, cancelled: 1 });
    expect(summary.volumes).toEqual({ lavaveis: 15, nao_lavaveis: 2, tampas_secundarias: 4, total: 21 });
  });

  it("lista vazia zera tudo", () => {
    expect(summarizeAppointments([])).toEqual({
      counts: { scheduled: 0, checked_in: 0, cancelled: 0 },
      volumes: { lavaveis: 0, nao_lavaveis: 0, tampas_secundarias: 0, total: 0 },
    });
  });

  it("carga por RI: ativos (agendados + entregues), só agendados e volume previsto", () => {
    const loads = eventLoads(all);
    expect(loads.get(EVENT_ITABUNA)).toEqual({
      activeCount: 2,
      scheduledCount: 1,
      volumes: { lavaveis: 15, nao_lavaveis: 2, tampas_secundarias: 4, total: 21 },
    });
    expect(loads.get(EVENT_UNA)?.activeCount).toBe(1);
    expect(loads.size).toBe(2); // Unidade Fixa não entra
  });
});

describe("RIs", () => {
  const today = "2026-12-01";
  const events = [
    adminEvent({ id: "futuro", event_date: "2026-12-10" }),
    adminEvent({ id: "hoje", event_date: "2026-12-01", start_time: "13:00:00" }),
    adminEvent({ id: "passado", event_date: "2026-11-20" }),
    adminEvent({ id: "desativado", event_date: "2026-12-20", is_active: false }),
  ];

  it("visões de listagem", () => {
    expect(filterEvents(events, "upcoming_active", today).map((e) => e.id)).toEqual(["hoje", "futuro"]);
    expect(filterEvents(events, "all_active", today).map((e) => e.id)).toEqual(["passado", "hoje", "futuro"]);
    expect(filterEvents(events, "closed", today).map((e) => e.id)).toEqual(["desativado", "passado"]);
    expect(filterEvents(events, "all", today)).toHaveLength(4);
  });

  it("formulário de edição normaliza HH:MM:SS para HH:MM", () => {
    const values = eventToFormValues(adminEvent({ start_time: "07:30:00", end_time: "11:45:00", notes: null }));
    expect(values).toMatchObject({ startTime: "07:30", endTime: "11:45", notes: "", eventDate: "2026-12-10" });
  });

  it("editar RI com grafia antiga já corrige o município para o nome oficial", () => {
    expect(eventToFormValues(adminEvent({ municipality: "Itabuna-BA" })).municipality).toBe("Itabuna");
    expect(eventToFormValues(adminEvent({ municipality: "ilheus / BA" })).municipality).toBe("Ilhéus");
    expect(eventToFormValues(adminEvent({ municipality: "Cidade Fora da Lista" })).municipality).toBe("Cidade Fora da Lista");
  });

  it("mudar a data pede confirmação só se houver agendados", () => {
    const event = adminEvent();
    expect(scheduledAffectedByDateChange(event, "2026-12-10", all)).toBe(0);
    expect(scheduledAffectedByDateChange(event, "2026-12-11", all)).toBe(1);
    expect(scheduledAffectedByDateChange(event, "2026-12-11", [itabunaCheckedIn, itabunaCancelled])).toBe(0);
  });

  it("opções de município: RIs, Unidade Fixa e produtores, sem repetição, A–Z", () => {
    const options = municipalityOptions([adminEvent(), adminEvent({ municipality: "itabuna" }), { municipality: "Una" }], all);
    expect(options).toEqual(["Ilhéus", "Itabuna", "Una"]);
  });
});

describe("pesquisa de município", () => {
  const options = [...BAHIA_MUNICIPALITIES];

  it("sem texto lista todos os 417", () => {
    expect(searchMunicipalities(options, "")).toHaveLength(417);
    expect(searchMunicipalities(options, "   ")).toHaveLength(417);
  });

  it("ignora acento, caixa e sufixo -BA", () => {
    expect(searchMunicipalities(options, "ILHEUS")[0]).toBe("Ilhéus");
    expect(searchMunicipalities(options, "ilhéus-ba")[0]).toBe("Ilhéus");
    expect(searchMunicipalities(options, "urucuca")).toEqual(["Uruçuca"]);
  });

  it("ordena: exato, começa com, palavra começa com, contém", () => {
    const result = searchMunicipalities(options, "una");
    expect(result[0]).toBe("Una");
    expect(result.indexOf("Unaí")).toBe(-1); // Unaí é de MG
    const vitoria = searchMunicipalities(options, "vitoria");
    expect(vitoria[0]).toBe("Vitória da Conquista");
    expect(vitoria).toContain("São José da Vitória");
    expect(vitoria.indexOf("Vitória da Conquista")).toBeLessThan(vitoria.indexOf("São José da Vitória"));
  });

  it("nada encontrado devolve lista vazia", () => {
    expect(searchMunicipalities(options, "zzz")).toEqual([]);
  });

  it("acha o nome oficial a partir de grafia livre", () => {
    expect(findMunicipality(options, "ilheus-ba")).toBe("Ilhéus");
    expect(findMunicipality(options, " itabuna ")).toBe("Itabuna");
    expect(findMunicipality(options, "Cidade Inventada")).toBeNull();
    expect(findMunicipality(options, "")).toBeNull();
  });
});

describe("formatação", () => {
  it("destino de RI e de Unidade Fixa", () => {
    expect(destinationOf(itabunaScheduled).label).toBe("RI: Itabuna — Parque de Exposições");
    expect(destinationOf(fixedFromUna)).toMatchObject({ kind: "Unidade Fixa", municipality: "Ilhéus-BA", label: "Unidade Fixa — Ilhéus-BA" });
    expect(destinationOf(adminAppointment({ event: null })).label).toBe("RI (não encontrado)");
  });

  it("telefone celular, fixo e fora do padrão", () => {
    expect(formatPhoneBR("73999329734")).toBe("(73) 99932-9734");
    expect(formatPhoneBR("7332311234")).toBe("(73) 3231-1234");
    expect(formatPhoneBR("123")).toBe("123");
    expect(formatPhoneBR(null)).toBeNull();
  });

  it("carimbo em America/Bahia (UTC-3), inclusive virando o dia", () => {
    expect(formatBahiaDateTime("2026-12-10T13:45:00Z")).toBe("10/12/2026 10:45");
    expect(formatBahiaDateTime("2026-12-11T01:30:00+00:00")).toBe("10/12/2026 22:30");
    expect(formatBahiaDateTime(null)).toBeNull();
    expect(formatBahiaDateTime("não é data")).toBeNull();
  });

  it("faixa de horário e chave de município", () => {
    expect(formatTimeRange("08:00:00", "12:30:00")).toBe("08:00 às 12:30");
    expect(municipalityKey("Ilhéus-BA")).toBe("ilheus");
    expect(municipalityKey(" ILHÉUS / BA ")).toBe("ilheus");
    expect(municipalityKey("Barra do Rocha")).toBe("barra do rocha");
  });

  it("ordena por data, agendados primeiro e nome do produtor", () => {
    const sameDay = [itabunaCancelled, itabunaCheckedIn, itabunaScheduled];
    expect(sortAppointments(sameDay).map((a) => a.status)).toEqual(["scheduled", "checked_in", "cancelled"]);
    expect(sortAppointments(all)[0]?.id).toBe("a-fixa");
  });
});
