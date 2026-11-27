import { describe, expect, it } from "vitest";
import { returnReceiptFixture } from "./return-receipt.test-helpers";
import {
  cancellationText,
  formatBahiaInstant,
  issuedDate,
  issuedDateTime,
  receiptLocation,
  receiptPrintTitle,
  receiptSections,
  returnReceiptRetention,
  showsContaminatedNotice,
  walletEntries,
} from "./return-receipt-view";

describe("datas do Comprovante (horário da Bahia)", () => {
  it("dia da entrega e data/hora vêm do instante de emissão", () => {
    const receipt = returnReceiptFixture({ issued_at: "2026-12-11T01:30:00Z" });
    expect(issuedDate(receipt)).toBe("2026-12-10");
    expect(issuedDateTime(receipt)).toBe("10/12/2026 22:30");
    expect(formatBahiaInstant(null)).toBe("");
    expect(formatBahiaInstant("ontem")).toBe("");
  });

  it("guarda de 1 ano contada da entrega", () => {
    const retention = returnReceiptRetention(returnReceiptFixture(), "2026-12-15");
    expect(retention.keepUntil).toBe("2027-12-10");
    expect(retention.withinMandatoryPeriod).toBe(true);
    expect(returnReceiptRetention(returnReceiptFixture(), "2027-12-11").withinMandatoryPeriod).toBe(false);
  });
});

describe("conteúdo", () => {
  it("seções por Grupo de Recebimento na ordem do Talão, com totais em unidades e kg", () => {
    expect(receiptSections(returnReceiptFixture())).toEqual([
      {
        group: "lavavel_nao_contaminada",
        label: "Laváveis não contaminadas",
        lines: ["PEAD 1 L — 63 un", "PEAD — 12 kg"],
        total: "63 un + 12 kg",
      },
      {
        group: "nao_lavavel_contaminada",
        label: "Não laváveis contaminadas",
        lines: ["Plástico flexível — 2 kg"],
        total: "2 kg",
      },
    ]);
  });

  it("aviso dos órgãos fiscalizadores só com laváveis contaminadas", () => {
    expect(showsContaminatedNotice(returnReceiptFixture())).toBe(false);
    expect(
      showsContaminatedNotice(returnReceiptFixture({ items: [{ group: "lavavel_contaminada", material: "coex", quantity: 2 }] })),
    ).toBe(true);
  });

  it("local, título do PDF e aviso de cancelado", () => {
    expect(receiptLocation(returnReceiptFixture())).toBe("Parque de Exposições — Itabuna");
    expect(receiptPrintTitle(returnReceiptFixture())).toBe("Comprovante de Devolução ARISBA-2026-000001");
    expect(cancellationText(returnReceiptFixture({ cancelled_by_name: "Gerente Teste", cancelled_at: "2026-12-10T14:00:00Z" }))).toMatch(
      /^A ARISBA cancelou este comprovante por Gerente Teste em 10\/12\/2026 11:00\. Ele não vale como prova/,
    );
    expect(cancellationText(returnReceiptFixture())).toMatch(/^A ARISBA cancelou este comprovante\. /);
  });
});

describe("walletEntries", () => {
  it("junta emitidos e anexados do mais recente ao mais antigo", () => {
    const emitido = returnReceiptFixture({ id: "e1", issued_at: "2026-12-10T13:45:00Z" });
    const antigo = returnReceiptFixture({ id: "e0", issued_at: "2026-11-01T12:00:00Z" });
    const anexado = { id: "a1", delivered_at: "2026-11-20", created_at: "2026-11-20T15:00:00Z" };
    const entries = walletEntries([antigo, emitido], [anexado]);
    expect(entries.map((entry) => `${entry.kind}:${entry.receipt.id}`)).toEqual(["issued:e1", "attached:a1", "issued:e0"]);
  });
});
