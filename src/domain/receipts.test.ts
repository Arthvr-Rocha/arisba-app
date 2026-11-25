import { describe, expect, it } from "vitest";
import {
  RECEIPT_MAX_BYTES,
  describeReceiptRetention,
  receiptRetentionUntil,
  receiptStoragePath,
  validateReceiptFile,
} from "./receipts";
import { buildCreateReceiptSchema, createReceiptSchema } from "./schemas";

const TODAY = "2026-11-25";
const APPOINTMENT_ID = "3f2b8c1e-9a4d-4e6b-8c2a-1d5e7f9a0b3c";

describe("guarda mínima ADAB (1 ano)", () => {
  it("entrega + 365 dias corridos, inclusive em ano bissexto", () => {
    expect(receiptRetentionUntil("2026-11-25")).toBe("2027-11-25");
    expect(receiptRetentionUntil("2027-03-01")).toBe("2028-02-29");
    expect(receiptRetentionUntil("2024-02-29")).toBe("2025-02-28");
  });

  it("indica se ainda está dentro do período obrigatório", () => {
    expect(describeReceiptRetention("2026-11-25", TODAY)).toEqual({
      keepUntil: "2027-11-25",
      daysRemaining: 365,
      withinMandatoryPeriod: true,
    });
    expect(describeReceiptRetention("2025-11-25", TODAY)).toMatchObject({ daysRemaining: 0, withinMandatoryPeriod: true });
    expect(describeReceiptRetention("2025-11-24", TODAY)).toMatchObject({ daysRemaining: -1, withinMandatoryPeriod: false });
  });
});

describe("validateReceiptFile", () => {
  it.each(["image/jpeg", "image/png", "image/webp", "application/pdf"])("aceita %s", (mimeType) => {
    expect(validateReceiptFile({ mimeType, sizeBytes: 1000 })).toEqual({ ok: true, mimeType });
  });

  it("rejeita tipo não suportado (ex.: HEIC), vazio e acima de 10 MB", () => {
    expect(validateReceiptFile({ mimeType: "image/heic", sizeBytes: 1000 })).toEqual({ ok: false, reason: "unsupported_type" });
    expect(validateReceiptFile({ mimeType: "image/jpeg", sizeBytes: 0 })).toEqual({ ok: false, reason: "empty" });
    expect(validateReceiptFile({ mimeType: "application/pdf", sizeBytes: RECEIPT_MAX_BYTES })).toMatchObject({ ok: true });
    expect(validateReceiptFile({ mimeType: "application/pdf", sizeBytes: RECEIPT_MAX_BYTES + 1 })).toEqual({ ok: false, reason: "too_large" });
  });

  it("caminho no bucket começa pela pasta do usuário, sem prefixo do bucket", () => {
    expect(receiptStoragePath("user-1", "rec-9", "application/pdf")).toBe("user-1/rec-9.pdf");
    expect(receiptStoragePath("user-1", "rec-9", "image/jpeg")).toBe("user-1/rec-9.jpg");
  });
});

describe("createReceiptSchema", () => {
  it("aceita entrega hoje, agendamento opcional e observação aparada", () => {
    const parsed = buildCreateReceiptSchema(TODAY).parse({
      deliveredAt: TODAY,
      appointmentId: APPOINTMENT_ID,
      notes: "  Entregue no RI de Itabuna  ",
    });
    expect(parsed).toEqual({ deliveredAt: TODAY, appointmentId: APPOINTMENT_ID, notes: "Entregue no RI de Itabuna" });
  });

  it("campos opcionais vazios viram undefined", () => {
    expect(createReceiptSchema.parse({ deliveredAt: TODAY, appointmentId: "", notes: "" })).toEqual({
      deliveredAt: TODAY,
      appointmentId: undefined,
      notes: undefined,
    });
  });

  it("rejeita data futura, data inválida e agendamento que não é UUID", () => {
    const schema = buildCreateReceiptSchema(TODAY);
    expect(schema.safeParse({ deliveredAt: "2026-11-26" }).success).toBe(false);
    expect(schema.safeParse({ deliveredAt: "2026-02-30" }).success).toBe(false);
    expect(schema.safeParse({ deliveredAt: TODAY, appointmentId: "abc" }).success).toBe(false);
  });

  it("rejeita observação acima de 500 caracteres", () => {
    expect(createReceiptSchema.safeParse({ deliveredAt: TODAY, notes: "x".repeat(501) }).success).toBe(false);
  });
});
