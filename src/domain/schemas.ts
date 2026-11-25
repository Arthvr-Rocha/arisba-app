import { z } from "zod";
import { isValidIsoDate } from "./deadlines";
import { extractChNFe, parseChNFe } from "./nfe";

/** Texto obrigatório: aparado, com limites de tamanho. */
const requiredText = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min, { error: `Informe ao menos ${min} caracteres.` })
    .max(max, { error: `Use no máximo ${max} caracteres.` });

/** Texto opcional: aparado; string vazia vira `undefined`. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, { error: `Use no máximo ${max} caracteres.` })
    .optional()
    .transform((value) => (value ? value : undefined));

/** Data civil `YYYY-MM-DD` que existe no calendário (rejeita 2026-02-30, 2025-02-29). */
export const isoDateSchema = z
  .string()
  .refine(isValidIsoDate, { error: "Data inválida (use AAAA-MM-DD)." });

/** Horário `HH:MM` (00:00 a 23:59). */
const timeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: "Horário inválido (use HH:MM)." });

/**
 * Telefone brasileiro normalizado para dígitos com DDD (10 ou 11 dígitos).
 * Aceita máscara e prefixo +55; string vazia vira `undefined`.
 */
function normalizePhone(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  let digits = value.replace(/\D/g, "");
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55")) {
    digits = digits.slice(2);
  }
  return digits === "" ? undefined : digits;
}

const phoneSchema = z
  .string()
  .optional()
  .transform(normalizePhone)
  .refine((value) => value === undefined || /^\d{10,11}$/.test(value), {
    error: "Telefone inválido (informe DDD + número).",
  });

// ---------------------------------------------------------------------------
// Perfil do produtor
// ---------------------------------------------------------------------------

export const producerProfileSchema = z.object({
  name: requiredText(2, 120),
  municipality: requiredText(2, 80),
  propertyName: optionalText(120),
  phone: phoneSchema,
});
export type ProducerProfileInput = z.input<typeof producerProfileSchema>;
export type ProducerProfile = z.output<typeof producerProfileSchema>;

// ---------------------------------------------------------------------------
// Registro de NF-e
// ---------------------------------------------------------------------------

/** Chave opcional: aceita entrada crua (formatada ou URL) e normaliza para 44 dígitos. */
const optionalChNFeSchema = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value ? value : undefined))
  .refine((value) => value === undefined || parseChNFe(value).ok, {
    error: "Chave de acesso da NF-e inválida.",
  })
  .transform((value) => (value === undefined ? undefined : (extractChNFe(value) ?? undefined)));

const nfeRecordBaseSchema = z.object({
  emissionDate: isoDateSchema,
  label: optionalText(40),
  chNFe: optionalChNFeSchema,
});

/**
 * Monta o schema de NF-e. Com `referenceDate` (hoje em America/Bahia),
 * também rejeita data de emissão futura.
 */
export function buildCreateNfeRecordSchema(referenceDate?: string) {
  return nfeRecordBaseSchema.superRefine((record, ctx) => {
    if (referenceDate !== undefined && record.emissionDate > referenceDate) {
      ctx.addIssue({
        code: "custom",
        path: ["emissionDate"],
        message: "A data de emissão não pode ser futura.",
      });
    }
    if (record.chNFe !== undefined) {
      const parsed = parseChNFe(record.chNFe);
      if (parsed.ok) {
        const keyYearMonth = `${parsed.data.year}-${String(parsed.data.month).padStart(2, "0")}`;
        if (record.emissionDate.slice(0, 7) !== keyYearMonth) {
          ctx.addIssue({
            code: "custom",
            path: ["emissionDate"],
            message: "Ano/mês da emissão não conferem com a chave da NF-e.",
          });
        }
      }
    }
  });
}

/** Schema estrutural (sem checagem de data futura). Use `buildCreateNfeRecordSchema(hoje)` no fluxo real. */
export const createNfeRecordSchema = buildCreateNfeRecordSchema();
export type CreateNfeRecordInput = z.input<typeof createNfeRecordSchema>;
export type CreateNfeRecord = z.output<typeof createNfeRecordSchema>;

// ---------------------------------------------------------------------------
// Volumes e agendamento
// ---------------------------------------------------------------------------

const volumeCountSchema = z
  .number()
  .int({ error: "Use números inteiros." })
  .min(0, { error: "A quantidade não pode ser negativa." });

export const packagingVolumesSchema = z
  .object({
    lavaveis: volumeCountSchema,
    nao_lavaveis: volumeCountSchema,
    tampas_secundarias: volumeCountSchema,
  })
  .refine((v) => v.lavaveis + v.nao_lavaveis + v.tampas_secundarias > 0, {
    error: "Informe ao menos uma embalagem.",
  });

export const appointmentDestinationSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("receiving_event"), receivingEventId: z.uuid() }),
  z.object({ type: z.literal("fixed_unit") }),
]);

export const createAppointmentSchema = z.object({
  destination: appointmentDestinationSchema,
  scheduledDate: isoDateSchema,
  volumes: packagingVolumesSchema,
  notes: optionalText(500),
});
export type CreateAppointmentInput = z.input<typeof createAppointmentSchema>;
export type CreateAppointment = z.output<typeof createAppointmentSchema>;

// ---------------------------------------------------------------------------
// Recebimento Itinerante (RI)
// ---------------------------------------------------------------------------

export const createReceivingEventSchema = z
  .object({
    municipality: requiredText(2, 80),
    locationName: requiredText(2, 120),
    address: requiredText(5, 200),
    eventDate: isoDateSchema,
    startTime: timeSchema,
    endTime: timeSchema,
    notes: optionalText(500),
  })
  .refine((e) => e.endTime > e.startTime, {
    path: ["endTime"],
    error: "O horário de término deve ser após o início.",
  });
export type CreateReceivingEventInput = z.input<typeof createReceivingEventSchema>;
export type CreateReceivingEvent = z.output<typeof createReceivingEventSchema>;

// ---------------------------------------------------------------------------
// Comprovante de devolução
// ---------------------------------------------------------------------------

/** UUID opcional; string vazia vira `undefined`. */
const optionalUuidSchema = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value ? value : undefined))
  .pipe(z.uuid({ error: "Agendamento inválido." }).optional());

/**
 * Monta o schema do comprovante. Com `referenceDate` (hoje em America/Bahia),
 * rejeita data de entrega futura.
 */
export function buildCreateReceiptSchema(referenceDate?: string) {
  return z
    .object({
      deliveredAt: isoDateSchema,
      appointmentId: optionalUuidSchema,
      notes: optionalText(500),
    })
    .superRefine((receipt, ctx) => {
      if (referenceDate !== undefined && receipt.deliveredAt > referenceDate) {
        ctx.addIssue({
          code: "custom",
          path: ["deliveredAt"],
          message: "A data da entrega não pode ser futura.",
        });
      }
    });
}

/** Schema estrutural (sem checagem de data futura). Use `buildCreateReceiptSchema(hoje)` no fluxo real. */
export const createReceiptSchema = buildCreateReceiptSchema();
export type CreateReceiptInput = z.input<typeof createReceiptSchema>;
export type CreateReceipt = z.output<typeof createReceiptSchema>;
