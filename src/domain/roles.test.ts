import { describe, expect, it } from "vitest";
import { STAFF_ROLE_LABEL, isArisbaStaff, staffPermissions } from "./roles";
import type { UserRole } from "./types";

describe("isArisbaStaff", () => {
  it.each([
    ["arisba_admin", true],
    ["arisba_operator", true],
    ["producer", false],
    [null, false],
    [undefined, false],
  ] as [UserRole | null | undefined, boolean][])("%s → %s", (role, expected) => {
    expect(isArisbaStaff(role)).toBe(expected);
  });
});

describe("staffPermissions", () => {
  it("Gestor ARISBA: RIs, planilha e cancelamento", () => {
    expect(staffPermissions("arisba_admin")).toEqual({ manageEvents: true, exportSpreadsheet: true, cancelAppointments: true });
  });

  it("Operador ARISBA: sem RIs, planilha nem cancelamento", () => {
    expect(staffPermissions("arisba_operator")).toEqual({ manageEvents: false, exportSpreadsheet: false, cancelAppointments: false });
  });

  it("rótulos seguem o glossário", () => {
    expect(STAFF_ROLE_LABEL).toEqual({ arisba_admin: "Gestor ARISBA", arisba_operator: "Operador ARISBA" });
  });
});
