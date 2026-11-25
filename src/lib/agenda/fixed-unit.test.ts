import { describe, expect, it } from "vitest";
import { FIXED_UNIT, isFixedUnitConfigured, phoneHref } from "./fixed-unit";

describe("Unidade Fixa", () => {
  it("dados completos informados pela ARISBA", () => {
    expect(FIXED_UNIT.address).toBe("Rodovia Ilhéus/Itabuna, km 22, Bairro Salobrinho — CEP 45663-000");
    expect(FIXED_UNIT.municipality).toBe("Ilhéus-BA");
    expect(FIXED_UNIT.openingHours).toBe("Segunda a sexta, das 8h às 17h");
    expect(FIXED_UNIT.openWeekdays).toEqual([1, 2, 3, 4, 5]);
    expect(FIXED_UNIT.phone).toBe("(73) 99932-9734");
    expect(FIXED_UNIT.email).toBe("ilheuscampolimpo@gmail.com");
    expect(isFixedUnitConfigured()).toBe(true);
  });

  it("gera link tel: internacional só para telefone com DDD", () => {
    expect(phoneHref("(73) 99932-9734")).toBe("tel:+5573999329734");
    expect(phoneHref("(73) 3231-0000")).toBe("tel:+557332310000");
    expect(phoneHref("99932-9734")).toBeNull();
    expect(phoneHref(null)).toBeNull();
  });
});
