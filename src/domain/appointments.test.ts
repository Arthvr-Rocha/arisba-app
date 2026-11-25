import { describe, expect, it } from "vitest";
import { checkAppointmentDate, isoWeekday, totalVolume } from "./appointments";

const TODAY = "2026-11-25"; // quarta-feira

describe("isoWeekday", () => {
  it.each([
    ["2026-11-22", 0], // domingo
    ["2026-11-25", 3], // quarta
    ["2026-11-28", 6], // sábado
    ["2024-02-29", 4], // quinta (bissexto)
  ])("%s → %i", (date, weekday) => {
    expect(isoWeekday(date)).toBe(weekday);
  });

  it("rejeita data inválida", () => {
    expect(() => isoWeekday("2026-02-30")).toThrow(RangeError);
  });
});

describe("checkAppointmentDate — RI", () => {
  it("aceita quando a data agendada é a data do RI (hoje ou futura)", () => {
    expect(checkAppointmentDate({ destination: "receiving_event", scheduledDate: "2026-12-10", eventDate: "2026-12-10", today: TODAY })).toEqual({ ok: true });
    expect(checkAppointmentDate({ destination: "receiving_event", scheduledDate: TODAY, eventDate: TODAY, today: TODAY })).toEqual({ ok: true });
  });

  it("rejeita data diferente da do RI ou RI sem data", () => {
    expect(checkAppointmentDate({ destination: "receiving_event", scheduledDate: "2026-12-11", eventDate: "2026-12-10", today: TODAY })).toEqual({ ok: false, reason: "event_date_mismatch" });
    expect(checkAppointmentDate({ destination: "receiving_event", scheduledDate: "2026-12-10", today: TODAY })).toEqual({ ok: false, reason: "event_date_mismatch" });
  });

  it("rejeita RI que já passou", () => {
    expect(checkAppointmentDate({ destination: "receiving_event", scheduledDate: "2026-11-24", eventDate: "2026-11-24", today: TODAY })).toEqual({ ok: false, reason: "event_past" });
  });
});

describe("checkAppointmentDate — Unidade Fixa", () => {
  it("aceita hoje e datas futuras sem restrição de dia", () => {
    expect(checkAppointmentDate({ destination: "fixed_unit", scheduledDate: TODAY, today: TODAY })).toEqual({ ok: true });
    expect(checkAppointmentDate({ destination: "fixed_unit", scheduledDate: "2026-11-29", today: TODAY, fixedUnitOpenWeekdays: null })).toEqual({ ok: true });
  });

  it("rejeita data passada", () => {
    expect(checkAppointmentDate({ destination: "fixed_unit", scheduledDate: "2026-11-24", today: TODAY })).toEqual({ ok: false, reason: "past" });
  });

  it("respeita os dias de funcionamento configurados", () => {
    const weekdays = [1, 2, 3, 4, 5];
    expect(checkAppointmentDate({ destination: "fixed_unit", scheduledDate: "2026-11-27", today: TODAY, fixedUnitOpenWeekdays: weekdays })).toEqual({ ok: true });
    expect(checkAppointmentDate({ destination: "fixed_unit", scheduledDate: "2026-11-28", today: TODAY, fixedUnitOpenWeekdays: weekdays })).toEqual({ ok: false, reason: "fixed_unit_closed" });
  });
});

describe("totalVolume", () => {
  it("soma as três categorias", () => {
    expect(totalVolume({ lavaveis: 10, nao_lavaveis: 2, tampas_secundarias: 3 })).toBe(15);
    expect(totalVolume({ lavaveis: 0, nao_lavaveis: 0, tampas_secundarias: 0 })).toBe(0);
  });
});
