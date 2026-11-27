import { describe, expect, it } from "vitest";
import {
  CPF_CNPJ_MASKED_LENGTH,
  CPF_CNPJ_MESSAGES,
  cpfCnpjKindOf,
  formatCpfCnpj,
  maskCpfCnpjInput,
  parseCpfCnpj,
  readCpfCnpjKind,
} from "./cpf-cnpj";

// Números de teste gerados pela regra (sem dados reais de pessoas ou empresas).
const CPF = "52998224725";
const CNPJ = "11222333000181";

describe("parseCpfCnpj — válidos", () => {
  it.each([
    [CPF, "cpf"],
    ["529.982.247-25", "cpf"],
    [" 529 982 247 25 ", "cpf"],
    [CNPJ, "cnpj"],
    ["11.222.333/0001-81", "cnpj"],
    ["11222333/0001-81", "cnpj"],
  ] as const)("%j → %s", (input, kind) => {
    const result = parseCpfCnpj(input);
    expect(result).toEqual({ ok: true, digits: kind === "cpf" ? CPF : CNPJ, kind });
  });

  it("CPF cujo resto dá 0 ou 1 (dígito 0)", () => {
    expect(parseCpfCnpj("100.000.001-08").ok).toBe(true);
  });
});

describe("parseCpfCnpj — inválidos", () => {
  it.each([
    ["", "empty"],
    ["   ", "empty"],
    ["529.982.247-2a", "invalid_characters"],
    ["CPF 52998224725", "invalid_characters"],
    ["5299822472", "invalid_length"],
    ["529982247250", "invalid_length"],
    ["1122233300018", "invalid_length"],
    ["111.111.111-11", "repeated_digits"],
    ["00000000000000", "repeated_digits"],
    ["529.982.247-24", "invalid_check_digit"],
    ["529.982.247-15", "invalid_check_digit"],
    ["11.222.333/0001-82", "invalid_check_digit"],
    ["11.222.333/0001-71", "invalid_check_digit"],
  ] as const)("%j → %s", (input, reason) => {
    expect(parseCpfCnpj(input)).toEqual({ ok: false, reason });
  });

  it("toda falha tem mensagem em português", () => {
    for (const message of Object.values(CPF_CNPJ_MESSAGES)) expect(message.length).toBeGreaterThan(10);
  });
});

describe("formatCpfCnpj", () => {
  it("mascara CPF e CNPJ", () => {
    expect(formatCpfCnpj(CPF)).toBe("529.982.247-25");
    expect(formatCpfCnpj(CNPJ)).toBe("11.222.333/0001-81");
  });

  it("outro tamanho volta como veio", () => {
    expect(formatCpfCnpj("123")).toBe("123");
  });
});

describe("parseCpfCnpj com a opção escolhida", () => {
  it("CPF escolhido exige 11 números; CNPJ escolhido exige 14", () => {
    expect(parseCpfCnpj(CPF, "cpf")).toEqual({ ok: true, digits: CPF, kind: "cpf" });
    expect(parseCpfCnpj(CNPJ, "cnpj")).toEqual({ ok: true, digits: CNPJ, kind: "cnpj" });
    expect(parseCpfCnpj(CNPJ, "cpf")).toEqual({ ok: false, reason: "cpf_length" });
    expect(parseCpfCnpj(CPF, "cnpj")).toEqual({ ok: false, reason: "cnpj_length" });
    expect(parseCpfCnpj("529.982.247", "cpf")).toEqual({ ok: false, reason: "cpf_length" });
  });

  it("mensagens apontam a outra opção", () => {
    expect(CPF_CNPJ_MESSAGES.cpf_length).toMatch(/escolha CNPJ/);
    expect(CPF_CNPJ_MESSAGES.cnpj_length).toMatch(/escolha CPF/);
  });

  it("dígito errado continua sendo dígito errado", () => {
    expect(parseCpfCnpj("529.982.247-24", "cpf")).toEqual({ ok: false, reason: "invalid_check_digit" });
  });
});

describe("maskCpfCnpjInput (enquanto digita)", () => {
  it.each([
    ["", ""],
    ["5", "5"],
    ["529", "529"],
    ["5299", "529.9"],
    ["5299822", "529.982.2"],
    ["5299822472", "529.982.247-2"],
    ["52998224725", "529.982.247-25"],
  ])("CPF %j → %j", (raw, masked) => {
    expect(maskCpfCnpjInput(raw, "cpf")).toBe(masked);
  });

  it.each([
    ["11", "11"],
    ["112", "11.2"],
    ["112223", "11.222.3"],
    ["112223330", "11.222.333/0"],
    ["1122233300018", "11.222.333/0001-8"],
    ["11222333000181", "11.222.333/0001-81"],
  ])("CNPJ %j → %j", (raw, masked) => {
    expect(maskCpfCnpjInput(raw, "cnpj")).toBe(masked);
  });

  it("CPF para no 11º número; CNPJ no 14º; letras e símbolos somem", () => {
    expect(maskCpfCnpjInput("22222222222222222222", "cpf")).toBe("222.222.222-22");
    expect(maskCpfCnpjInput("22222222222222222222", "cnpj")).toBe("22.222.222/2222-22");
    expect(maskCpfCnpjInput("abc529.982.247-25xyz", "cpf")).toBe("529.982.247-25");
  });

  it("trocar a opção remascara o que já foi digitado", () => {
    expect(maskCpfCnpjInput(maskCpfCnpjInput("11222333000181", "cnpj"), "cpf")).toBe("112.223.330-00");
    expect(maskCpfCnpjInput(maskCpfCnpjInput("52998224725", "cpf"), "cnpj")).toBe("52.998.224/725");
  });

  it("cabe no tamanho do campo e passa no validador", () => {
    expect(maskCpfCnpjInput("9".repeat(30), "cpf")).toHaveLength(CPF_CNPJ_MASKED_LENGTH.cpf);
    expect(maskCpfCnpjInput("9".repeat(30), "cnpj")).toHaveLength(CPF_CNPJ_MASKED_LENGTH.cnpj);
    expect(parseCpfCnpj(maskCpfCnpjInput(CPF, "cpf"), "cpf").ok).toBe(true);
    expect(parseCpfCnpj(maskCpfCnpjInput(CNPJ, "cnpj"), "cnpj").ok).toBe(true);
  });
});

describe("cpfCnpjKindOf / readCpfCnpjKind", () => {
  it("documento salvo define a opção marcada", () => {
    expect(cpfCnpjKindOf(CNPJ)).toBe("cnpj");
    expect(cpfCnpjKindOf("11.222.333/0001-81")).toBe("cnpj");
    expect(cpfCnpjKindOf(CPF)).toBe("cpf");
    expect(cpfCnpjKindOf(null)).toBe("cpf");
  });

  it("valor do formulário", () => {
    expect(readCpfCnpjKind("cnpj")).toBe("cnpj");
    expect(readCpfCnpjKind("cpf")).toBe("cpf");
    expect(readCpfCnpjKind(null)).toBe("cpf");
    expect(readCpfCnpjKind("x")).toBe("cpf");
  });
});
