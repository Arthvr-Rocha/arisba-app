import { describe, expect, it } from "vitest";
import { adminAppointment, fixedUnitAppointment } from "./admin-fixtures.test-helpers";
import {
  APPOINTMENT_EXPORT_COLUMNS,
  appointmentExportRow,
  appointmentsExportFilename,
  buildAppointmentsXlsx,
} from "./appointments-export";
import { readStoredZip } from "./xlsx.test-helpers";

describe("planilha de Agendamentos", () => {
  it("cabeçalho pt-BR na ordem combinada", () => {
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
      "Laváveis",
      "Não Laváveis",
      "Tampas e Secundárias",
      "Volume Total",
      "Check-in em (Bahia)",
      "Observações",
    ]);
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
    expect(sheet).toContain('<autoFilter ref="A1:O3"/>');
    expect(sheet).toContain('<t xml:space="preserve">=cmd|\' /C calc\'!A0</t>');
    expect(sheet).not.toContain("<f>");
    expect(sheet).toContain("Não Laváveis");
  });

  it("nome do arquivo com a data", () => {
    expect(appointmentsExportFilename("2026-11-26")).toBe("arisba-agendamentos-2026-11-26.xlsx");
  });
});
