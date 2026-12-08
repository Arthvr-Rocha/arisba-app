import { describe, expect, it } from "vitest";
import type { LocalAppointment } from "@/lib/offline/db";
import {
  filterEventsByMunicipality,
  formatTime,
  formatWeekdayDate,
  initialMunicipalityFilter,
  municipalitiesOf,
  splitMyAppointments,
} from "./agenda-view";

describe("formatação", () => {
  it("data com dia da semana e horário curto", () => {
    expect(formatWeekdayDate("2026-12-10")).toBe("Quinta, 10/12/2026");
    expect(formatWeekdayDate("2026-11-29")).toBe("Domingo, 29/11/2026");
    expect(formatTime("08:30:00")).toBe("08:30");
  });
});

describe("municípios", () => {
  const events = [{ municipality: "Itabuna" }, { municipality: "Ilhéus" }, { municipality: " ilheus " }, { municipality: "Una" }];

  it("lista sem repetir (ignora acento/caixa) em ordem alfabética", () => {
    expect(municipalitiesOf(events)).toEqual(["Ilhéus", "Itabuna", "Una"]);
  });

  it("filtra ignorando acento/caixa; null = todos", () => {
    expect(filterEventsByMunicipality(events, "ILHEUS")).toHaveLength(2);
    expect(filterEventsByMunicipality(events, null)).toHaveLength(4);
  });

  it("RI gravado com sufixo de UF (\"Itabuna-BA\") é o mesmo município do perfil \"Itabuna\"", () => {
    // Bug: o Produtor de Itabuna não via o RI salvo com a grafia antiga, e o filtro
    // listava "Itabuna" e "Itabuna-BA" como dois municípios.
    const mixed = [{ municipality: "Itabuna-BA" }, { municipality: "Itabuna" }, { municipality: "Ilhéus - BA" }];
    expect(municipalitiesOf(mixed)).toEqual(["Ilhéus", "Itabuna"]);
    expect(filterEventsByMunicipality(mixed, "Itabuna")).toHaveLength(2);
    expect(initialMunicipalityFilter(municipalitiesOf(mixed), "Ilhéus-BA")).toBe("Ilhéus");
  });

  it("filtro inicial usa o município do perfil só se houver RI nele", () => {
    expect(initialMunicipalityFilter(["Ilhéus", "Itabuna"], "ilheus")).toBe("Ilhéus");
    expect(initialMunicipalityFilter(["Ilhéus", "Itabuna"], "Coaraci")).toBeNull();
    expect(initialMunicipalityFilter(["Ilhéus"], null)).toBeNull();
  });
});

describe("splitMyAppointments", () => {
  const base = {
    user_id: "u",
    destination_type: "fixed_unit" as const,
    receiving_event_id: null,
    vol_lavaveis: 1,
    vol_nao_lavaveis: 0,
    vol_tampas_secundarias: 0,
    checked_in_at: null,
    checked_in_by: null,
    notes: null,
    created_at: "x",
    updated_at: "x",
    event: null,
  };
  const a = (id: string, scheduled_date: string, status: LocalAppointment["status"]): LocalAppointment => ({
    ...base,
    id,
    scheduled_date,
    status,
  });

  it("próximos agendados primeiro; histórico do mais recente ao mais antigo", () => {
    const { upcoming, history } = splitMyAppointments(
      [
        a("later", "2026-12-20", "scheduled"),
        a("soon", "2026-11-30", "scheduled"),
        a("done", "2026-11-01", "checked_in"),
        a("cancelled", "2026-12-05", "cancelled"),
        a("missed", "2026-11-10", "scheduled"),
      ],
      "2026-11-25",
    );
    expect(upcoming.map((x) => x.id)).toEqual(["soon", "later"]);
    expect(history.map((x) => x.id)).toEqual(["cancelled", "missed", "done"]);
  });
});
