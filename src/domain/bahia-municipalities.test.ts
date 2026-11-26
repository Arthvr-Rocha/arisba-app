import { describe, expect, it } from "vitest";
import { BAHIA_MUNICIPALITIES } from "./bahia-municipalities";

describe("BAHIA_MUNICIPALITIES", () => {
  it("tem os 417 municípios do IBGE, sem repetição", () => {
    expect(BAHIA_MUNICIPALITIES).toHaveLength(417);
    expect(new Set(BAHIA_MUNICIPALITIES).size).toBe(417);
  });

  it("está em ordem alfabética pt-BR", () => {
    const sorted = [...BAHIA_MUNICIPALITIES].sort((a, b) => a.localeCompare(b, "pt-BR"));
    expect(BAHIA_MUNICIPALITIES).toEqual(sorted);
  });

  it("inclui os municípios atendidos pela ARISBA, com acento", () => {
    for (const name of ["Ilhéus", "Itabuna", "Una", "Uruçuca", "Canavieiras", "São José da Vitória", "Dias d'Ávila"]) {
      expect(BAHIA_MUNICIPALITIES).toContain(name);
    }
  });

  it("nomes aparados, sem sufixo de UF", () => {
    for (const name of BAHIA_MUNICIPALITIES) {
      expect(name).toBe(name.trim());
      expect(name).not.toMatch(/-\s*BA$/i);
    }
  });
});
