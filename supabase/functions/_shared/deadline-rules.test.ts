import { describe, expect, it } from "vitest";
import * as domain from "../../../src/domain/deadlines";
import { ALERT_MILESTONES as DOMAIN_MILESTONES, OFFICIAL_TIME_ZONE as DOMAIN_TZ } from "../../../src/domain/types";
import * as mirror from "./deadline-rules.ts";

/** Todos os subconjuntos de marcos já enviados (16 combinações). */
const SENT_SUBSETS = Array.from({ length: 16 }, (_, mask) =>
  mirror.ALERT_MILESTONES.filter((_, index) => (mask >> index) & 1),
);

describe("deadline-rules.ts espelha src/domain/deadlines.ts", () => {
  it("mesmos marcos e mesmo fuso", () => {
    expect([...mirror.ALERT_MILESTONES]).toEqual([...DOMAIN_MILESTONES]);
    expect(mirror.OFFICIAL_TIME_ZONE).toBe(DOMAIN_TZ);
  });

  it("getPendingAlertMilestone idêntico para -5..400 dias × 16 combinações de enviados", () => {
    for (let days = -5; days <= 400; days += 1) {
      for (const sent of SENT_SUBSETS) {
        expect(mirror.getPendingAlertMilestone(days, sent), `${days} dias, enviados ${sent.join(",")}`).toBe(
          domain.getPendingAlertMilestone(days, sent),
        );
      }
    }
  });

  it("addDays e calculateDaysRemaining idênticos (inclui 29/02 e virada de ano)", () => {
    const starts = ["2023-02-28", "2024-02-28", "2024-02-29", "2025-12-31", "2026-11-25", "2027-03-01"];
    for (const start of starts) {
      for (let offset = -400; offset <= 400; offset += 7) {
        const date = mirror.addDays(start, offset);
        expect(date).toBe(domain.addDays(start, offset));
        expect(mirror.calculateDaysRemaining(date, start)).toBe(domain.calculateDaysRemaining(date, start));
      }
    }
  });

  it("todayInBahia idêntico perto da meia-noite (UTC-3)", () => {
    for (const iso of ["2026-11-25T02:59:59Z", "2026-11-25T03:00:00Z", "2026-12-31T23:30:00Z", "2027-01-01T03:00:00Z"]) {
      expect(mirror.todayInBahia(new Date(iso))).toBe(domain.todayInBahia(new Date(iso)));
    }
    expect(mirror.todayInBahia(new Date("2026-11-25T02:59:59Z"))).toBe("2026-11-24");
  });

  it("rejeita datas inválidas como o domínio", () => {
    for (const value of ["2026-02-30", "26-01-01", "2026-13-01", ""]) {
      expect(() => mirror.addDays(value, 1)).toThrow(RangeError);
      expect(() => domain.addDays(value, 1)).toThrow(RangeError);
    }
  });
});
