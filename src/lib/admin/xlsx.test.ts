import { describe, expect, it } from "vitest";
import {
  XLSX_MIME_TYPE,
  buildXlsx,
  columnLetter,
  crc32,
  excelBahiaDateTimeSerial,
  excelDateSerial,
  xmlText,
} from "./xlsx";
import { readStoredZip } from "./xlsx.test-helpers";

const encoder = new TextEncoder();

describe("crc32", () => {
  it("bate com os valores de referência", () => {
    expect(crc32(encoder.encode(""))).toBe(0);
    expect(crc32(encoder.encode("123456789"))).toBe(0xcbf43926);
    expect(crc32(encoder.encode("The quick brown fox jumps over the lazy dog"))).toBe(0x414fa339);
  });
});

describe("columnLetter", () => {
  it.each([
    [0, "A"],
    [14, "O"],
    [25, "Z"],
    [26, "AA"],
    [27, "AB"],
    [701, "ZZ"],
    [702, "AAA"],
  ])("%i → %s", (index, letters) => {
    expect(columnLetter(index)).toBe(letters);
  });
});

describe("datas no sistema do Excel", () => {
  it("dia civil vira série inteira (1900-03-01 = 61; 2026-12-10 = 46366)", () => {
    expect(excelDateSerial("1900-03-01")).toEqual({ serial: 61, format: "date" });
    expect(excelDateSerial("2026-12-10")).toEqual({ serial: 46366, format: "date" });
  });

  it("data inválida → null", () => {
    expect(excelDateSerial("2026-02-30")).toBeNull();
    expect(excelDateSerial("10/12/2026")).toBeNull();
    expect(excelDateSerial("")).toBeNull();
  });

  it("instante UTC vira data e hora da Bahia (UTC-3), truncado no minuto", () => {
    // 2026-12-11 01:30:59Z = 10/12/2026 22:30 na Bahia
    const value = excelBahiaDateTimeSerial("2026-12-11T01:30:59Z");
    expect(value?.format).toBe("datetime");
    expect(value?.serial).toBeCloseTo(46366 + (22 * 60 + 30) / 1440, 10);
  });

  it("sem check-in ou inválido → null", () => {
    expect(excelBahiaDateTimeSerial(null)).toBeNull();
    expect(excelBahiaDateTimeSerial(undefined)).toBeNull();
    expect(excelBahiaDateTimeSerial("ontem")).toBeNull();
  });
});

describe("xmlText", () => {
  it("escapa &, <, > e aspas e mantém acentos", () => {
    expect(xmlText('Tampas & "secundárias" <ok>')).toBe("Tampas &amp; &quot;secundárias&quot; &lt;ok&gt;");
    expect(xmlText("Ilhéus · Não Laváveis · ç")).toBe("Ilhéus · Não Laváveis · ç");
  });

  it("remove caracteres de controle que o XML não aceita, mas mantém quebra de linha e tab", () => {
    expect(xmlText("a\u0000b\u0007c\u001Fd\te\nf\rg")).toBe("abcd\te\nf\rg");
  });

  it("remove metade solta de par substituto e mantém emoji inteiro", () => {
    expect(xmlText("x\uD800y")).toBe("xy");
    expect(xmlText("x\uDC00y")).toBe("xy");
    expect(xmlText("ok 👍")).toBe("ok 👍");
  });
});

describe("buildXlsx", () => {
  const sheet = {
    name: "Agendamentos",
    columns: [
      { header: "Data", width: 14 },
      { header: "Produtor", width: 28 },
      { header: "Volume", width: 10 },
      { header: "Check-in", width: 19 },
    ],
    rows: [
      [excelDateSerial("2026-12-10"), "José & Filhos", 13, excelBahiaDateTimeSerial("2026-12-11T01:30:00Z")],
      [excelDateSerial("2026-12-02"), "=HYPERLINK(\"http://golpe\")", 0, null],
    ],
  };
  const bytes = buildXlsx(sheet);
  const files = readStoredZip(bytes);
  const sheetXml = files.get("xl/worksheets/sheet1.xml") ?? "";

  it("é um zip válido com as 6 partes do pacote, CRC conferido", () => {
    expect([...bytes.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    expect([...files.keys()]).toEqual([
      "[Content_Types].xml",
      "_rels/.rels",
      "xl/workbook.xml",
      "xl/_rels/workbook.xml.rels",
      "xl/styles.xml",
      "xl/worksheets/sheet1.xml",
    ]);
    expect(XLSX_MIME_TYPE).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  });

  it("todas as partes são XML bem formado", () => {
    for (const [name, xml] of files) {
      expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'), name).toBe(true);
      // Sem caractere de controle proibido e com as tags de abertura/fechamento da raiz.
      expect(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(xml), name).toBe(false);
    }
    expect(files.get("[Content_Types].xml")).toContain('PartName="/xl/worksheets/sheet1.xml"');
    expect(files.get("xl/workbook.xml")).toContain('<sheet name="Agendamentos" sheetId="1" r:id="rId1"/>');
  });

  it("cabeçalho em negrito (estilo 1), fixo no topo e com filtro", () => {
    expect(sheetXml).toContain('<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>');
    expect(sheetXml).toContain('<c r="A1" t="inlineStr" s="1"><is><t xml:space="preserve">Data</t></is></c>');
    expect(sheetXml).toContain('<autoFilter ref="A1:D3"/>');
    expect(files.get("xl/styles.xml")).toContain('<font><b/><sz val="11"/><color rgb="FFFFFFFF"/>');
  });

  it("largura das colunas", () => {
    expect(sheetXml).toContain('<col min="1" max="1" width="14" customWidth="1"/>');
    expect(sheetXml).toContain('<col min="2" max="2" width="28" customWidth="1"/>');
  });

  it("número como número, data como data formatada e texto escapado", () => {
    expect(sheetXml).toContain('<c r="A2" s="2"><v>46366</v></c>');
    expect(sheetXml).toContain('<c r="B2" t="inlineStr"><is><t xml:space="preserve">José &amp; Filhos</t></is></c>');
    expect(sheetXml).toContain('<c r="C2"><v>13</v></c>');
    expect(sheetXml).toMatch(/<c r="D2" s="3"><v>46366\.9375\d*<\/v><\/c>/);
    expect(sheetXml).toContain('<c r="C3"><v>0</v></c>');
    expect(files.get("xl/styles.xml")).toContain('<numFmt numFmtId="164" formatCode="dd/mm/yyyy"/>');
    expect(files.get("xl/styles.xml")).toContain('<numFmt numFmtId="165" formatCode="dd/mm/yyyy hh:mm"/>');
  });

  it("texto com cara de fórmula vai como texto (inlineStr), nunca como fórmula", () => {
    expect(sheetXml).toContain(
      '<c r="B3" t="inlineStr"><is><t xml:space="preserve">=HYPERLINK(&quot;http://golpe&quot;)</t></is></c>',
    );
    expect(sheetXml).not.toContain("<f>");
  });

  it("célula vazia é omitida", () => {
    expect(sheetXml).not.toContain('r="D3"');
  });

  it("mesmos dados → mesmos bytes (sem data/hora de geração no zip)", () => {
    expect(buildXlsx(sheet)).toEqual(bytes);
  });

  it("planilha só com cabeçalho continua válida", () => {
    const empty = readStoredZip(buildXlsx({ ...sheet, rows: [] }));
    expect(empty.get("xl/worksheets/sheet1.xml")).toContain('<autoFilter ref="A1:D1"/>');
  });
});
