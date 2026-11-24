import { describe, expect, it } from "vitest";
import {
  buildCreateNfeRecordSchema,
  createAppointmentSchema,
  createNfeRecordSchema,
  createReceivingEventSchema,
  isoDateSchema,
  packagingVolumesSchema,
  producerProfileSchema,
} from "./schemas";

const VALID_KEY = "29241112345678000195550010000001231123456787"; // emissão nov/2024
const EVENT_ID = "3f2b8c1e-9a4d-4e6b-8c2a-1d5e7f9a0b3c";

describe("isoDateSchema", () => {
  it("rejeita data inexistente", () => {
    expect(isoDateSchema.safeParse("2026-02-30").success).toBe(false);
    expect(isoDateSchema.safeParse("2025-02-29").success).toBe(false);
    expect(isoDateSchema.safeParse("2026-13-01").success).toBe(false);
  });

  it("aceita 29/02 em ano bissexto", () => {
    expect(isoDateSchema.safeParse("2024-02-29").success).toBe(true);
  });

  it("rejeita formatos fora de YYYY-MM-DD", () => {
    expect(isoDateSchema.safeParse("29/02/2024").success).toBe(false);
    expect(isoDateSchema.safeParse("2024-2-9").success).toBe(false);
  });
});

describe("producerProfileSchema", () => {
  it("normaliza telefone e trata campos opcionais vazios", () => {
    const result = producerProfileSchema.parse({
      name: "  Maria Souza ",
      municipality: "Ilhéus",
      propertyName: "",
      phone: "+55 (73) 99876-5432",
    });
    expect(result).toEqual({
      name: "Maria Souza",
      municipality: "Ilhéus",
      propertyName: undefined,
      phone: "73998765432",
    });
  });

  it("rejeita telefone sem DDD", () => {
    expect(
      producerProfileSchema.safeParse({ name: "Maria", municipality: "Ilhéus", phone: "98765432" }).success,
    ).toBe(false);
  });
});

describe("createNfeRecordSchema", () => {
  it("aceita registro manual sem chave", () => {
    expect(createNfeRecordSchema.safeParse({ emissionDate: "2024-11-05", label: "Lote soja" }).success).toBe(true);
  });

  it("aceita chave válida formatada e normaliza para 44 dígitos", () => {
    const result = createNfeRecordSchema.parse({
      emissionDate: "2024-11-05",
      chNFe: VALID_KEY.match(/.{1,4}/g)!.join(" "),
    });
    expect(result.chNFe).toBe(VALID_KEY);
  });

  it("rejeita chave com DV inválido", () => {
    const badKey = `${VALID_KEY.slice(0, 43)}0`;
    expect(createNfeRecordSchema.safeParse({ emissionDate: "2024-11-05", chNFe: badKey }).success).toBe(false);
  });

  it("rejeita emissão com ano/mês diferentes da chave", () => {
    expect(createNfeRecordSchema.safeParse({ emissionDate: "2024-12-05", chNFe: VALID_KEY }).success).toBe(false);
  });

  it("com data de referência, rejeita emissão futura", () => {
    const schema = buildCreateNfeRecordSchema("2026-11-24");
    expect(schema.safeParse({ emissionDate: "2026-11-24" }).success).toBe(true);
    expect(schema.safeParse({ emissionDate: "2026-11-25" }).success).toBe(false);
  });
});

describe("packagingVolumesSchema", () => {
  it("rejeita volumes zerados", () => {
    expect(packagingVolumesSchema.safeParse({ lavaveis: 0, nao_lavaveis: 0, tampas_secundarias: 0 }).success).toBe(
      false,
    );
  });

  it("rejeita negativos e fracionados", () => {
    expect(packagingVolumesSchema.safeParse({ lavaveis: -1, nao_lavaveis: 2, tampas_secundarias: 0 }).success).toBe(
      false,
    );
    expect(packagingVolumesSchema.safeParse({ lavaveis: 1.5, nao_lavaveis: 0, tampas_secundarias: 0 }).success).toBe(
      false,
    );
  });
});

describe("createAppointmentSchema", () => {
  const volumes = { lavaveis: 10, nao_lavaveis: 2, tampas_secundarias: 0 };

  it("aceita agendamento em RI", () => {
    const result = createAppointmentSchema.safeParse({
      destination: { type: "receiving_event", receivingEventId: EVENT_ID },
      scheduledDate: "2026-12-10",
      volumes,
    });
    expect(result.success).toBe(true);
  });

  it("aceita agendamento na Unidade Fixa", () => {
    const result = createAppointmentSchema.safeParse({
      destination: { type: "fixed_unit" },
      scheduledDate: "2026-12-10",
      volumes,
    });
    expect(result.success).toBe(true);
  });

  it("rejeita agendamento com volumes zerados", () => {
    const result = createAppointmentSchema.safeParse({
      destination: { type: "fixed_unit" },
      scheduledDate: "2026-12-10",
      volumes: { lavaveis: 0, nao_lavaveis: 0, tampas_secundarias: 0 },
    });
    expect(result.success).toBe(false);
  });

  it("rejeita RI sem id válido", () => {
    const result = createAppointmentSchema.safeParse({
      destination: { type: "receiving_event", receivingEventId: "abc" },
      scheduledDate: "2026-12-10",
      volumes,
    });
    expect(result.success).toBe(false);
  });
});

describe("createReceivingEventSchema", () => {
  const base = {
    municipality: "Itabuna",
    locationName: "Parque de Exposições",
    address: "Av. Principal, s/n",
    eventDate: "2026-12-15",
  };

  it("aceita horário válido", () => {
    expect(createReceivingEventSchema.safeParse({ ...base, startTime: "08:00", endTime: "12:00" }).success).toBe(true);
  });

  it.each([
    ["12:00", "08:00"],
    ["08:00", "08:00"],
  ])("rejeita endTime <= startTime (%s → %s)", (startTime, endTime) => {
    const result = createReceivingEventSchema.safeParse({ ...base, startTime, endTime });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.path).toEqual(["endTime"]);
  });

  it("rejeita horário fora de HH:MM", () => {
    expect(createReceivingEventSchema.safeParse({ ...base, startTime: "8:00", endTime: "24:00" }).success).toBe(false);
  });
});
