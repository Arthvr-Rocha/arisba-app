import { describe, expect, it } from "vitest";
import { ARISBA_REGION_MUNICIPALITIES, BAHIA_MUNICIPALITIES, prioritizeMunicipalities } from "./bahia-municipalities";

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

describe("lista de municípios do cadastro do Produtor", () => {
  it("região da ARISBA vem primeiro (ordem alfabética), depois o resto, sem perder nem repetir", () => {
    expect(prioritizeMunicipalities(["Almadina", "Barra", "Cairu", "Ilhéus"], ["Ilhéus", "Barra"])).toEqual([
      "Barra",
      "Ilhéus",
      "Almadina",
      "Cairu",
    ]);
  });

  it("ignora nome da região que não está na lista completa", () => {
    expect(prioritizeMunicipalities(["Almadina", "Una"], ["Una", "Cidade Inventada"])).toEqual(["Una", "Almadina"]);
  });

  it("todo município da região da ARISBA existe na lista do IBGE (sem erro de grafia)", () => {
    for (const name of ARISBA_REGION_MUNICIPALITIES) expect(BAHIA_MUNICIPALITIES).toContain(name);
  });

  it("com os dados reais: 417 opções, Ilhéus e Itabuna entre as primeiras", () => {
    const options = prioritizeMunicipalities(BAHIA_MUNICIPALITIES, ARISBA_REGION_MUNICIPALITIES);
    expect(options).toHaveLength(417);
    expect(new Set(options).size).toBe(417);
    const regionCount = ARISBA_REGION_MUNICIPALITIES.length;
    expect(options.slice(0, regionCount)).toContain("Ilhéus");
    expect(options.slice(0, regionCount)).toContain("Itabuna");
    expect(options.slice(regionCount)).not.toContain("Ilhéus");
  });
});
