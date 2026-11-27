import { describe, expect, it } from "vitest";
import { adminAppointment, adminReceipt, fixedUnitAppointment } from "./admin-fixtures.test-helpers";
import {
  APPOINTMENT_EXPORT_COLUMNS,
  appointmentExportRow,
  appointmentsExportFilename,
  buildAppointmentsXlsx,
} from "./appointments-export";
import { readStoredZip } from "./xlsx.test-helpers";

describe("planilha de Agendamentos", () => {
  it("cabeçalho: colunas antigas na mesma ordem (previsão identificada) + recebido e Comprovante", () => {
    expect(APPOINTMENT_EXPORT_COLUMNS.map((c) => c.header)).toEqual([
      "Data Agendada",
      "Status",
      "Tipo de Destino",
      "Município do Destino",
      "Local de Recebimento",
      "Produtor",
      "Município do Produtor",
      "Propriedade",
      "Telefone",
      "Previsto: Laváveis",
      "Previsto: Não Laváveis",
      "Previsto: Tampas e Secundárias",
      "Previsto: Total",
      "Check-in em (Bahia)",
      "Observações",
      "CPF/CNPJ",
      "Nº do Comprovante",
      "Situação do Comprovante",
      "Recebido: Laváveis não contaminadas (un)",
      "Recebido: Laváveis não contaminadas (kg)",
      "Recebido: Laváveis contaminadas (un)",
      "Recebido: Laváveis contaminadas (kg)",
      "Recebido: Não laváveis contaminadas (kg)",
      "Recebido por",
      "Devolvido por (Portador)",
      "Documento do Portador",
      "Observações do Check-in",
    ]);
  });

  it("Comprovante válido: previsão e recebido lado a lado (un e kg), quem recebeu e Portador", () => {
    const row = appointmentExportRow(
      adminAppointment({
        status: "checked_in",
        checked_in_at: "2026-12-11T01:30:00Z",
        receipts: [
          adminReceipt({
            receipt_number: "ARISBA-2026-000009",
            carrier_name: "Portador Teste",
            carrier_document: "12.345.678-9",
            notes: "Chegou molhado",
            items: [
              { group: "lavavel_nao_contaminada", material: "pead", volume: "1", quantity: 63 },
              { group: "lavavel_nao_contaminada", material: "coex", volume: "5", quantity: 7 },
              { group: "lavavel_nao_contaminada", material: "pead", kg: 12.5 },
              { group: "lavavel_contaminada", material: "metal", quantity: 2 },
              { group: "nao_lavavel_contaminada", material: "papelao", kg: 1.25 },
              { group: "nao_lavavel_contaminada", material: "plastico_flexivel", kg: 2 },
            ],
          }),
        ],
      }),
    );
    expect(row.slice(9, 13)).toEqual([10, 2, 1, 13]);
    expect(row.slice(15)).toEqual([
      "529.982.247-25",
      "ARISBA-2026-000009",
      "Válido",
      70,
      12.5,
      2,
      0,
      3.25,
      "Encarregado Teste",
      "Portador Teste",
      "12.345.678-9",
      "Chegou molhado",
    ]);
  });

  it("Comprovante cancelado aparece como Cancelado (sem somar o recebido)", () => {
    const row = appointmentExportRow(
      adminAppointment({ receipts: [adminReceipt({ status: "cancelled", cancelled_at: "2026-12-10T14:00:00Z" })] }),
    );
    expect(row.slice(16, 24)).toEqual(["ARISBA-2026-000001", "Cancelado", null, null, null, null, null, "Encarregado Teste"]);
  });

  it("sem Comprovante: colunas do recebido vazias", () => {
    const row = appointmentExportRow(adminAppointment({ producer: { ...adminAppointment().producer!, cpf_cnpj: null } }));
    expect(row.slice(15)).toEqual(["", "", "", null, null, null, null, null, "", "", "", ""]);
  });

  it("linha de RI com check-in: data como data, volumes como número, telefone formatado e carimbo na Bahia", () => {
    const row = appointmentExportRow(
      adminAppointment({
        status: "checked_in",
        checked_in_at: "2026-12-11T01:30:00Z",
        notes: "Trouxe 2 bombonas a mais",
      }),
    );
    expect(row.slice(0, 13)).toEqual([
      { serial: 46366, format: "date" },
      "Entregue / Check-in",
      "RI",
      "Itabuna",
      "Parque de Exposições",
      "José da Silva",
      "Itabuna",
      "Fazenda Boa Vista",
      "(73) 99932-9734",
      10,
      2,
      1,
      13,
    ]);
    const checkIn = row[13] as { serial: number; format: string };
    expect(checkIn.format).toBe("datetime");
    expect(checkIn.serial).toBeCloseTo(46366 + (22 * 60 + 30) / 1440, 10);
    expect(row[14]).toBe("Trouxe 2 bombonas a mais");
  });

  it("linha da Unidade Fixa sem perfil, propriedade nem check-in", () => {
    const row = appointmentExportRow(fixedUnitAppointment({ producer: null, scheduled_date: "2026-12-02" }));
    expect(row.slice(0, 9)).toEqual([
      { serial: 46358, format: "date" },
      "Agendado",
      "Unidade Fixa",
      "Ilhéus",
      "Unidade de Recebimento de Embalagens Vazias",
      "",
      "",
      "",
      "",
    ]);
    expect(row[13]).toBeNull();
  });

  it("município do destino sempre sem sufixo de UF (tabela dinâmica do Excel não separa grafias)", () => {
    const oldSpelling = appointmentExportRow(
      adminAppointment({ event: { ...adminAppointment().event!, municipality: "Itabuna-BA" } }),
    );
    expect(oldSpelling[3]).toBe("Itabuna");
    expect(appointmentExportRow(adminAppointment())[3]).toBe("Itabuna");
  });

  it("arquivo final: aba Agendamentos, 1 linha por agendamento e observação maliciosa só como texto", () => {
    const files = readStoredZip(
      buildAppointmentsXlsx([adminAppointment(), adminAppointment({ notes: "=cmd|' /C calc'!A0" })]),
    );
    const sheet = files.get("xl/worksheets/sheet1.xml") ?? "";
    expect(files.get("xl/workbook.xml")).toContain('<sheet name="Agendamentos"');
    expect(sheet.match(/<row /g)).toHaveLength(3);
    expect(sheet).toContain('<autoFilter ref="A1:AA3"/>');
    expect(sheet).toContain('<t xml:space="preserve">=cmd|\' /C calc\'!A0</t>');
    expect(sheet).not.toContain("<f>");
    expect(sheet).toContain("Não Laváveis");
  });

  it("nome do arquivo com a data", () => {
    expect(appointmentsExportFilename("2026-11-26")).toBe("arisba-agendamentos-2026-11-26.xlsx");
  });
});
