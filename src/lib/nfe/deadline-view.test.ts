import { describe, expect, it } from "vitest";
import {
  daysRemainingLabel,
  describeDeadline,
  formatIsoDateBR,
  maskChNFe,
  sortPendingByUrgency,
  splitNfeRecords,
} from "./deadline-view";

const TODAY = "2026-11-24";

function rec(id: string, due_date: string, status: "active" | "returned" = "active", returned_at: string | null = null) {
  return { id, due_date, status, returned_at };
}

describe("describeDeadline", () => {
  it("usa o semáforo do domínio", () => {
    expect(describeDeadline("2027-01-24", TODAY)).toEqual({ daysRemaining: 61, urgency: "verde" });
    expect(describeDeadline("2026-12-24", TODAY)).toEqual({ daysRemaining: 30, urgency: "vermelho" });
    expect(describeDeadline("2026-11-24", TODAY)).toEqual({ daysRemaining: 0, urgency: "vencido" });
  });
});

describe("sortPendingByUrgency", () => {
  it("vencido → vermelho → amarelo → verde e, dentro da faixa, vencimento mais próximo", () => {
    const sorted = sortPendingByUrgency(
      [
        rec("verde", "2027-06-01"),
        rec("amarelo", "2027-01-10"),
        rec("vencido-recente", "2026-11-20"),
        rec("vermelho-depois", "2026-12-20"),
        rec("vencido-antigo", "2026-01-01"),
        rec("vermelho-antes", "2026-12-01"),
      ],
      TODAY,
    );
    expect(sorted.map((r) => r.id)).toEqual([
      "vencido-antigo",
      "vencido-recente",
      "vermelho-antes",
      "vermelho-depois",
      "amarelo",
      "verde",
    ]);
  });
});

describe("splitNfeRecords", () => {
  it("separa pendentes e devolvidas (devolvidas mais recentes primeiro)", () => {
    const { pending, returned } = splitNfeRecords(
      [
        rec("p1", "2027-01-01"),
        rec("r-old", "2026-01-01", "returned", "2026-02-01T10:00:00Z"),
        rec("r-new", "2026-01-01", "returned", "2026-10-01T10:00:00Z"),
      ],
      TODAY,
    );
    expect(pending.map((r) => r.id)).toEqual(["p1"]);
    expect(returned.map((r) => r.id)).toEqual(["r-new", "r-old"]);
  });
});

describe("rótulos", () => {
  it.each([
    [45, "Faltam 45 dias"],
    [1, "Falta 1 dia"],
    [0, "Venceu hoje"],
    [-1, "Vencida há 1 dia"],
    [-12, "Vencida há 12 dias"],
  ])("%i → %s", (days, label) => {
    expect(daysRemainingLabel(days)).toBe(label);
  });

  it("formata data e mascara a chave", () => {
    expect(formatIsoDateBR("2026-08-10")).toBe("10/08/2026");
    expect(maskChNFe("29241112345678000195550010000001231123456787")).toBe("2924 11 … 6787");
  });
});
