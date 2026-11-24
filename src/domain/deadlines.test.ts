import { describe, expect, it } from "vitest";
import {
  calculateDaysRemaining,
  calculateDueDate,
  getPendingAlertMilestone,
  getUrgencyStatus,
  isValidIsoDate,
  todayInBahia,
} from "./deadlines";

describe("calculateDueDate", () => {
  it("soma 365 dias em ano comum", () => {
    expect(calculateDueDate("2025-03-10")).toBe("2026-03-10");
  });

  it("ano bissexto: 2024-01-01 vence em 2024-12-31 (365 dias corridos)", () => {
    expect(calculateDueDate("2024-01-01")).toBe("2024-12-31");
  });

  it("ano bissexto: 2024-02-29 vence em 2025-02-28", () => {
    expect(calculateDueDate("2024-02-29")).toBe("2025-02-28");
  });

  it("janela que atravessa 29/02: 2023-03-01 vence em 2024-02-29", () => {
    expect(calculateDueDate("2023-03-01")).toBe("2024-02-29");
  });

  it("virada de ano", () => {
    expect(calculateDueDate("2025-12-31")).toBe("2026-12-31");
  });

  it("rejeita data inválida", () => {
    expect(() => calculateDueDate("2025-02-29")).toThrow(RangeError);
    expect(() => calculateDueDate("10/03/2025")).toThrow(RangeError);
  });
});

describe("calculateDaysRemaining", () => {
  it("diferença positiva, zero e negativa", () => {
    expect(calculateDaysRemaining("2026-12-31", "2026-12-01")).toBe(30);
    expect(calculateDaysRemaining("2026-12-01", "2026-12-01")).toBe(0);
    expect(calculateDaysRemaining("2026-12-01", "2026-12-03")).toBe(-2);
  });

  it("atravessa 29/02 corretamente", () => {
    expect(calculateDaysRemaining("2024-03-01", "2024-02-28")).toBe(2);
  });
});

describe("getUrgencyStatus (fronteiras)", () => {
  it.each([
    [61, "verde"],
    [60, "amarelo"],
    [31, "amarelo"],
    [30, "vermelho"],
    [1, "vermelho"],
    [0, "vencido"],
    [-1, "vencido"],
  ] as const)("%i dias → %s", (days, expected) => {
    expect(getUrgencyStatus(days)).toBe(expected);
  });
});

describe("getPendingAlertMilestone", () => {
  it("nenhum marco antes de 90 dias", () => {
    expect(getPendingAlertMilestone(91, [])).toBeNull();
  });

  it.each([
    [90, 90],
    [60, 60],
    [30, 30],
    [7, 7],
  ] as const)("dispara o marco %i no dia exato", (days, milestone) => {
    expect(getPendingAlertMilestone(days, [])).toBe(milestone);
  });

  it("dentro da janela entre marcos dispara o marco já atingido", () => {
    expect(getPendingAlertMilestone(75, [])).toBe(90);
    expect(getPendingAlertMilestone(45, [90])).toBe(60);
  });

  it("não duplica marco já enviado", () => {
    expect(getPendingAlertMilestone(90, [90])).toBeNull();
    expect(getPendingAlertMilestone(85, [90])).toBeNull();
    expect(getPendingAlertMilestone(30, [90, 60, 30])).toBeNull();
    expect(getPendingAlertMilestone(3, [90, 60, 30, 7])).toBeNull();
  });

  it("janela perdida: 28 dias sem marco 30 enviado dispara 30", () => {
    expect(getPendingAlertMilestone(28, [90, 60])).toBe(30);
    expect(getPendingAlertMilestone(28, [])).toBe(30);
  });

  it("marcos menos urgentes não enviados são superados (sem aviso atrasado)", () => {
    expect(getPendingAlertMilestone(28, [30])).toBeNull();
    expect(getPendingAlertMilestone(5, [])).toBe(7);
  });

  it("nada a disparar quando vencido", () => {
    expect(getPendingAlertMilestone(0, [])).toBeNull();
    expect(getPendingAlertMilestone(-5, [])).toBeNull();
  });
});

describe("todayInBahia", () => {
  it("01:30 UTC ainda é o dia anterior na Bahia (UTC-3)", () => {
    expect(todayInBahia(new Date("2026-11-25T01:30:00Z"))).toBe("2026-11-24");
  });

  it("03:00 UTC é meia-noite na Bahia", () => {
    expect(todayInBahia(new Date("2026-11-25T03:00:00Z"))).toBe("2026-11-25");
    expect(todayInBahia(new Date("2026-11-25T02:59:59Z"))).toBe("2026-11-24");
  });

  it("retorna data ISO válida", () => {
    expect(isValidIsoDate(todayInBahia())).toBe(true);
  });
});
