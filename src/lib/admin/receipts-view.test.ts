import { describe, expect, it } from "vitest";
import { adminAppointment, adminReceipt } from "./admin-fixtures.test-helpers";
import { EMPTY_RECEIPT_FILTERS, filterReceipts, formatTonnes, listReceipts, receiptTotals } from "./receipts-view";

describe("total dos Comprovantes (aba Comprovantes do /admin)", () => {
  it("soma o peso em kg de todos os válidos, separa as unidades sem peso e ignora os cancelados", () => {
    const totals = receiptTotals([
      adminReceipt({
        id: "r1",
        items: [
          { group: "lavavel_nao_contaminada", material: "pead", volume: "1", quantity: 63 },
          { group: "nao_lavavel_contaminada", material: "plastico_flexivel", kg: 2.35 },
        ],
      }),
      adminReceipt({
        id: "r2",
        items: [
          { group: "lavavel_nao_contaminada", material: "pead", kg: 120.1 },
          { group: "lavavel_contaminada", material: "pead", quantity: 4 },
        ],
      }),
      adminReceipt({
        id: "r3",
        status: "cancelled",
        items: [{ group: "nao_lavavel_contaminada", material: "plastico_flexivel", kg: 999 }],
      }),
    ]);
    expect(totals.count).toBe(2);
    expect(totals.kg).toBe(122.45);
    expect(totals.unitsWithoutWeight).toBe(67);
    expect(totals.byGroup.lavavel_nao_contaminada).toEqual({ units: 63, kg: 120.1 });
    expect(totals.byGroup.nao_lavavel_contaminada).toEqual({ units: 0, kg: 2.35 });
  });

  it("sem Comprovantes: tudo zero", () => {
    expect(receiptTotals([])).toMatchObject({ count: 0, kg: 0, unitsWithoutWeight: 0 });
  });

  it("toneladas com 3 casas e vírgula", () => {
    expect(formatTonnes(122.45)).toBe("0,122 t");
    expect(formatTonnes(15_480)).toBe("15,480 t");
    expect(formatTonnes(0)).toBe("0,000 t");
  });
});

describe("lista e filtros dos Comprovantes", () => {
  const joao = adminReceipt({
    id: "r1",
    receipt_number: "ARISBA-2026-000012",
    issued_at: "2026-12-10T13:45:00Z",
    scheduled_date: "2026-12-10",
    producer_name: "João Conceição",
    producer_cpf_cnpj: "52998224725",
    producer_municipality: "Itabuna",
    destination_type: "receiving_event",
    location_name: "Parque de Exposições",
    location_municipality: "Itabuna",
  });
  const maria = adminReceipt({
    id: "r2",
    receipt_number: "ARISBA-2026-000013",
    issued_at: "2026-12-12T15:00:00Z",
    scheduled_date: "2026-12-12",
    producer_name: "Maria Souza",
    producer_cpf_cnpj: "11222333000181",
    producer_municipality: "Una",
    destination_type: "fixed_unit",
    location_name: "Unidade Fixa ARISBA",
    location_municipality: "Ilhéus",
  });
  const cancelada = adminReceipt({ id: "r3", receipt_number: "ARISBA-2026-000011", status: "cancelled", issued_at: "2026-12-09T12:00:00Z" });
  const all = [joao, maria, cancelada];
  const ids = (list: readonly { id: string }[]) => list.map((receipt) => receipt.id);

  it("junta os Comprovantes de todos os Agendamentos, do mais recente para o mais antigo", () => {
    const appointments = [adminAppointment({ id: "a1", receipts: [cancelada, joao] }), adminAppointment({ id: "a2", receipts: [maria] })];
    expect(ids(listReceipts(appointments))).toEqual(["r2", "r1", "r3"]);
  });

  it("padrão: só os válidos", () => {
    expect(ids(filterReceipts(all, EMPTY_RECEIPT_FILTERS))).toEqual(["r1", "r2"]);
    expect(ids(filterReceipts(all, { ...EMPTY_RECEIPT_FILTERS, status: "cancelled" }))).toEqual(["r3"]);
    expect(ids(filterReceipts(all, { ...EMPTY_RECEIPT_FILTERS, status: "all" }))).toEqual(["r1", "r2", "r3"]);
  });

  it("pesquisa por número (inteiro ou só o final), produtor sem acento, CPF/CNPJ com ou sem pontuação e local", () => {
    const search = (query: string) => ids(filterReceipts(all, { ...EMPTY_RECEIPT_FILTERS, query }));
    expect(search("13")).toEqual(["r2"]);
    expect(search("ARISBA-2026-000012")).toEqual(["r1"]);
    expect(search("joao conceicao")).toEqual(["r1"]);
    expect(search("529.982.247-25")).toEqual(["r1"]);
    expect(search("11.222.333/0001-81")).toEqual(["r2"]);
    expect(search("unidade fixa")).toEqual(["r2"]);
    expect(search("ninguém")).toEqual([]);
  });

  it("filtra por destino, município (do local ou do produtor) e período da entrega", () => {
    const by = (change: Partial<typeof EMPTY_RECEIPT_FILTERS>) => ids(filterReceipts(all, { ...EMPTY_RECEIPT_FILTERS, ...change }));
    expect(by({ destination: "fixed_unit" })).toEqual(["r2"]);
    expect(by({ destination: "events" })).toEqual(["r1"]);
    expect(by({ municipality: "Una" })).toEqual(["r2"]);
    expect(by({ municipality: "Ilhéus-BA" })).toEqual(["r2"]);
    expect(by({ from: "2026-12-11" })).toEqual(["r2"]);
    expect(by({ to: "2026-12-10" })).toEqual(["r1"]);
  });
});
