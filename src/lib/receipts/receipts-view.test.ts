import { describe, expect, it } from "vitest";
import type { LocalAppointment } from "@/lib/offline/db";
import { appointmentLabel, fileKindLabel, formatFileSize, linkableAppointments, receiptDownloadName } from "./receipts-view";

const base: LocalAppointment = {
  id: "a",
  user_id: "u",
  destination_type: "fixed_unit",
  receiving_event_id: null,
  scheduled_date: "2026-11-20",
  vol_lavaveis: 1,
  vol_nao_lavaveis: 0,
  vol_tampas_secundarias: 0,
  status: "checked_in",
  checked_in_at: null,
  checked_in_by: null,
  notes: null,
  created_at: "x",
  updated_at: "x",
  event: null,
};

describe("receipts-view", () => {
  it("tamanho e tipo do arquivo", () => {
    expect(formatFileSize(500)).toBe("1 KB");
    expect(formatFileSize(348_160)).toBe("340 KB");
    expect(formatFileSize(1_258_291)).toBe("1,2 MB");
    expect(fileKindLabel("application/pdf")).toBe("PDF");
    expect(fileKindLabel("image/jpeg")).toBe("Foto");
  });

  it("rótulo do agendamento (Unidade Fixa, RI e RI indisponível)", () => {
    expect(appointmentLabel(base, "Unidade Fixa")).toBe("20/11/2026 · Unidade Fixa");
    const ri: LocalAppointment = {
      ...base,
      destination_type: "receiving_event",
      event: {
        municipality: "Itabuna",
        location_name: "Parque de Exposições",
        address: "x",
        event_date: "2026-11-20",
        start_time: "08:00:00",
        end_time: "12:00:00",
      },
    };
    expect(appointmentLabel(ri, "Unidade Fixa")).toBe("20/11/2026 · Parque de Exposições (Itabuna)");
    expect(appointmentLabel({ ...ri, event: null }, "Unidade Fixa")).toBe("20/11/2026 · Recebimento itinerante");
  });

  it("agendamentos vinculáveis: sem cancelados, mais recentes primeiro", () => {
    const list = linkableAppointments([
      { ...base, id: "old", scheduled_date: "2026-01-01" },
      { ...base, id: "cancelled", status: "cancelled", scheduled_date: "2026-12-01" },
      { ...base, id: "new", scheduled_date: "2026-11-20", status: "scheduled" },
    ]);
    expect(list.map((a) => a.id)).toEqual(["new", "old"]);
  });

  it("nome do arquivo ao baixar", () => {
    expect(receiptDownloadName("2026-11-25", "application/pdf")).toBe("comprovante-devolucao-2026-11-25.pdf");
    expect(receiptDownloadName("2026-11-25", "image/jpeg")).toBe("comprovante-devolucao-2026-11-25.jpg");
  });
});
