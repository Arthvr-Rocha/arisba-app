import { describe, expect, it } from "vitest";
import { alertBannerText, summarizeDeadlineAlerts } from "./alert-summary";

const TODAY = "2026-11-25";

function note(id: string, dueDate: string, overrides: { status?: "active" | "returned"; label?: string | null } = {}) {
  return { id, due_date: dueDate, status: overrides.status ?? "active", label: overrides.label ?? null };
}

describe("summarizeDeadlineAlerts", () => {
  it("sem notas → null (banner não renderiza)", () => {
    expect(summarizeDeadlineAlerts([], TODAY)).toBeNull();
  });

  it("só notas verdes/amarelas → null (amarelo sozinho não polui)", () => {
    expect(
      summarizeDeadlineAlerts([note("a", "2027-06-01"), note("b", "2027-01-10")], TODAY),
    ).toBeNull();
  });

  it("notas devolvidas nunca contam, mesmo vencidas", () => {
    expect(summarizeDeadlineAlerts([note("a", "2026-10-01", { status: "returned" })], TODAY)).toBeNull();
  });

  it.each([
    ["2026-11-25", 0, "vencido"],
    ["2026-11-20", -5, "vencido"],
    ["2026-11-26", 1, "vermelho"],
    ["2026-12-25", 30, "vermelho"],
  ] as const)("vencimento %s (%i dias) entra como %s", (dueDate, days, kind) => {
    const summary = summarizeDeadlineAlerts([note("a", dueDate)], TODAY);
    expect(summary?.mostUrgent.daysRemaining).toBe(days);
    expect(summary?.overdue).toBe(kind === "vencido" ? 1 : 0);
    expect(summary?.urgent).toBe(kind === "vermelho" ? 1 : 0);
  });

  it("31 dias é amarelo (fora do banner)", () => {
    expect(summarizeDeadlineAlerts([note("a", "2026-12-26")], TODAY)).toBeNull();
  });

  it("conta faixas e escolhe o menor prazo como mais urgente", () => {
    const summary = summarizeDeadlineAlerts(
      [
        note("verde", "2027-08-01"),
        note("amarelo", "2027-01-15"),
        note("vermelho", "2026-12-10", { label: "Soja" }),
        note("vencida", "2026-11-22", { label: "Milho" }),
        note("vencida-antiga", "2026-11-01"),
      ],
      TODAY,
    );
    expect(summary).toEqual({
      overdue: 2,
      urgent: 1,
      attention: 1,
      mostUrgent: { id: "vencida-antiga", label: null, dueDate: "2026-11-01", daysRemaining: -24 },
    });
  });

  it("empate no prazo → desempate estável pelo id", () => {
    const summary = summarizeDeadlineAlerts([note("b", "2026-12-01"), note("a", "2026-12-01")], TODAY);
    expect(summary?.mostUrgent.id).toBe("a");
  });

  it("vira o dia em America/Bahia: o mesmo vencimento passa de vermelho a vencido", () => {
    expect(summarizeDeadlineAlerts([note("a", "2026-11-26")], "2026-11-25")?.urgent).toBe(1);
    expect(summarizeDeadlineAlerts([note("a", "2026-11-26")], "2026-11-26")?.overdue).toBe(1);
  });
});

describe("alertBannerText", () => {
  it("1 nota vencendo, com apelido", () => {
    const summary = summarizeDeadlineAlerts([note("a", "2026-12-05", { label: "Soja safra 26" })], TODAY);
    expect(summary).not.toBeNull();
    if (!summary) return;
    expect(alertBannerText(summary)).toEqual({
      title: "1 nota vence em até 30 dias",
      detail: "Mais urgente: “Soja safra 26” — Faltam 10 dias.",
      extra: null,
    });
  });

  it("várias vencidas, sem apelido", () => {
    const summary = summarizeDeadlineAlerts([note("a", "2026-11-24"), note("b", "2026-11-20")], TODAY);
    if (!summary) throw new Error("esperava resumo");
    expect(alertBannerText(summary)).toEqual({
      title: "2 notas com prazo vencido",
      detail: "Mais urgente: Nota sem apelido — Vencida há 5 dias.",
      extra: null,
    });
  });

  it("vencidas + vencendo + amarelas", () => {
    const summary = summarizeDeadlineAlerts(
      [
        note("a", "2026-11-25"),
        note("b", "2026-12-01"),
        note("c", "2026-12-02"),
        note("d", "2027-01-10"),
        note("e", "2027-01-12"),
      ],
      TODAY,
    );
    if (!summary) throw new Error("esperava resumo");
    expect(alertBannerText(summary)).toEqual({
      title: "1 nota vencida e 2 vencendo em até 30 dias",
      detail: "Mais urgente: Nota sem apelido — Venceu hoje.",
      extra: "Outras 2 notas vencem em até 60 dias.",
    });
  });

  it("1 amarela extra usa o singular", () => {
    const summary = summarizeDeadlineAlerts([note("a", "2026-12-01"), note("b", "2027-01-10")], TODAY);
    if (!summary) throw new Error("esperava resumo");
    expect(alertBannerText(summary).extra).toBe("Outra nota vence em até 60 dias.");
  });

  it("apelido longo é encurtado", () => {
    const summary = summarizeDeadlineAlerts([note("a", "2026-12-01", { label: "x".repeat(60) })], TODAY);
    if (!summary) throw new Error("esperava resumo");
    expect(alertBannerText(summary).detail).toContain(`“${"x".repeat(39)}…”`);
  });
});
