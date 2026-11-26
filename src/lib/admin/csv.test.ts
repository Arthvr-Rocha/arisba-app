import { describe, expect, it } from "vitest";
import { adminAppointment, fixedUnitAppointment } from "./admin-fixtures.test-helpers";
import {
  APPOINTMENT_CSV_HEADERS,
  CSV_BOM,
  appointmentCsvRow,
  appointmentsCsvFilename,
  buildAppointmentsCsv,
  csvCell,
  neutralizeFormula,
  toCsv,
} from "./csv";

describe("toCsv / csvCell", () => {
  it("começa com BOM UTF-8, usa ; e termina cada linha com \\r\\n", () => {
    const csv = toCsv([
      ["a", "b"],
      [1, 2],
    ]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.startsWith(CSV_BOM)).toBe(true);
    expect(csv).toBe("﻿a;b\r\n1;2\r\n");
  });

  it("mantém acentuação pt-BR intacta", () => {
    expect(toCsv([["Não Laváveis", "Ilhéus", "Observações", "ç"]])).toBe("﻿Não Laváveis;Ilhéus;Observações;ç\r\n");
  });

  it("aspas quando há ;, \", \\r ou \\n, duplicando aspas internas", () => {
    expect(csvCell("a;b")).toBe('"a;b"');
    expect(csvCell('disse "oi"')).toBe('"disse ""oi"""');
    expect(csvCell("linha 1\nlinha 2")).toBe('"linha 1\nlinha 2"');
    expect(csvCell("fim\r\n")).toBe('"fim\r\n"');
    expect(csvCell("simples, com vírgula")).toBe("simples, com vírgula");
  });

  it("vazios e números", () => {
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
    expect(csvCell("")).toBe("");
    expect(csvCell(0)).toBe("0");
    expect(csvCell(42)).toBe("42");
    expect(csvCell(Number.NaN)).toBe("");
  });
});

describe("bloqueio de CSV formula injection", () => {
  it.each(["=1+1", "+5511999", "-2+3", "@SUM(A1)", "\tcmd", "\rcmd", "  =HYPERLINK(\"x\")", " \t+1"])(
    "prefixa apóstrofo em %j",
    (value) => {
      expect(neutralizeFormula(value)).toBe(`'${value}`);
    },
  );

  it("não mexe em texto comum nem em sinais no meio", () => {
    expect(neutralizeFormula("Fazenda Boa-Vista")).toBe("Fazenda Boa-Vista");
    expect(neutralizeFormula("e-mail: a@b.com")).toBe("e-mail: a@b.com");
    expect(neutralizeFormula("(73) 99932-9734")).toBe("(73) 99932-9734");
  });

  it("aplica antes do escape (célula com aspas continua bem formada)", () => {
    expect(csvCell('=HYPERLINK("http://golpe";"clique")')).toBe('"\'=HYPERLINK(""http://golpe"";""clique"")"');
    expect(csvCell("-;x")).toBe("\"'-;x\"");
  });

  it("volumes numéricos nunca recebem apóstrofo", () => {
    const row = appointmentCsvRow(adminAppointment({ vol_lavaveis: 0, vol_nao_lavaveis: 0, vol_tampas_secundarias: 7 }));
    expect(row.slice(9, 13)).toEqual([0, 0, 7, 7]);
  });
});

describe("buildAppointmentsCsv", () => {
  it("cabeçalho pt-BR na ordem combinada", () => {
    const csv = buildAppointmentsCsv([]);
    expect(csv).toBe(`﻿${APPOINTMENT_CSV_HEADERS.join(";")}\r\n`);
    expect(APPOINTMENT_CSV_HEADERS).toEqual([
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

  it("linha de RI com check-in: data BR, status, telefone formatado e carimbo na Bahia", () => {
    const row = appointmentCsvRow(
      adminAppointment({
        status: "checked_in",
        checked_in_at: "2026-12-11T01:30:00Z",
        notes: "Trouxe 2 bombonas a mais",
      }),
    );
    expect(row).toEqual([
      "10/12/2026",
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
      "10/12/2026 22:30",
      "Trouxe 2 bombonas a mais",
    ]);
  });

  it("linha da Unidade Fixa sem perfil, propriedade nem check-in", () => {
    const row = appointmentCsvRow(fixedUnitAppointment({ producer: null, scheduled_date: "2026-12-02" }));
    expect(row.slice(0, 9)).toEqual([
      "02/12/2026",
      "Agendado",
      "Unidade Fixa",
      "Ilhéus",
      "Unidade de Recebimento de Embalagens Vazias",
      "",
      "",
      "",
      "",
    ]);
    expect(row[13]).toBe("");
  });

  it("município do destino sempre sem sufixo de UF (tabela dinâmica do Excel não separa grafias)", () => {
    const oldSpelling = appointmentCsvRow(
      adminAppointment({ event: { ...adminAppointment().event!, municipality: "Itabuna-BA" } }),
    );
    const newSpelling = appointmentCsvRow(adminAppointment());
    expect(oldSpelling[3]).toBe("Itabuna");
    expect(newSpelling[3]).toBe("Itabuna");
  });

  it("observação maliciosa sai neutralizada no arquivo final", () => {
    const csv = buildAppointmentsCsv([adminAppointment({ notes: "=cmd|' /C calc'!A0" })]);
    const lines = csv.slice(1).split("\r\n");
    expect(lines).toHaveLength(3); // cabeçalho + 1 linha + vazio após o \r\n final
    expect(lines[1]?.endsWith(";'=cmd|' /C calc'!A0")).toBe(true);
  });

  it("nome do arquivo com a data", () => {
    expect(appointmentsCsvFilename("2026-11-26")).toBe("arisba-agendamentos-2026-11-26.csv");
  });
});
