import { todayInBahia } from "@/domain/deadlines";
import { staffPermissions, type StaffPermissions } from "@/domain/roles";
import { receivedLinesSchema, type ReceivedLine } from "@/domain/receiving-groups";
import { SIGNATURE_MESSAGES, signatureProblem } from "@/domain/signature";
import { createReceivingEventSchema } from "@/domain/schemas";
import type { StaffRole } from "@/domain/types";
import { formatTime } from "@/lib/agenda/agenda-view";
import type { RemoteFailureKind } from "@/lib/offline/nfe-repository";
import type { AdminRemoteRepository, ReceivingEventPayload } from "./admin-repository";
import { formatBahiaDateTime } from "./admin-view";
import type { AdminAppointment, AdminEvent } from "./admin-types";
import type { EventFormValues } from "./admin-view";
import { appointmentsExportFilename, buildAppointmentsXlsx } from "./appointments-export";

export const ADMIN_MESSAGES = {
  // Também cobre sessão expirada (401/PGRST301 são "retryable" no classificador compartilhado).
  offline:
    "Não foi possível falar com o servidor. Confira a internet e tente de novo; se continuar, saia e entre de novo.",
  rejected: "O servidor recusou a alteração. Confira os dados e se sua conta é da equipe ARISBA.",
  managerOnly: "Só o Gestor ARISBA pode fazer isso.",
  nothingToExport: "Nenhum agendamento para exportar.",
  generic: "Não foi possível concluir agora. Tente novamente em instantes.",
  invalidForm: "Revise os campos destacados.",
  eventPast: "A data do RI não pode ser anterior a hoje.",
  municipalityRequired: "Escolha o município na lista.",
  eventDateRequired: "Informe a data do RI.",
  eventMissing: "Este RI não foi encontrado ou não pôde ser alterado. Atualize a lista.",
  appointmentChanged: "Este agendamento mudou desde que a lista foi carregada. Atualize e tente de novo.",
  notScheduled: "Só agendamentos com status Agendado podem receber check-in ou ser cancelados.",
  notCheckedIn: "Este agendamento não está com check-in.",
  notesTooLong: "Use no máximo 500 caracteres.",
  carrierNameRequired: "Informe o nome de quem entregou (ou deixe os dois campos em branco).",
  carrierNameLength: "Nome de quem entregou: de 2 a 120 caracteres.",
  carrierDocumentLength: "CPF/RG de quem entregou: de 3 a 30 caracteres.",
  checkInNoConnection: "Sem internet: o Check-in precisa de conexão para emitir o Comprovante. Tente quando tiver sinal.",
} as const;

export type EventFormField = keyof EventFormValues;
export type CheckInField = "lines" | "carrier" | "notes" | "receivedSignature" | "deliveredSignature";

export type AdminResult<T, F extends string = never> =
  | { ok: true; data: T }
  | { ok: false; message: string; fieldErrors: Partial<Record<F, string>> };

export interface CheckInInput {
  /** Linhas por Grupo de Recebimento (o que chegou). */
  lines: ReceivedLine[];
  /** Portador ("Devolvido por"): só quando quem entrega não é o Produtor. */
  carrierName: string;
  carrierDocument: string;
  notes: string;
  /** Assinatura de quem recebeu (Operador ou Gestor ARISBA logado), traço SVG do quadro. */
  receivedSignature: string;
  /** Assinatura de quem entregou (Produtor ou Portador). */
  deliveredSignature: string;
}

export interface CheckInDone {
  appointment: AdminAppointment;
  receiptNumber: string;
}

export interface UndoDone {
  appointment: AdminAppointment;
  /** `null` em Check-in antigo, de antes do Comprovante. */
  cancelledReceiptNumber: string | null;
}

/** "já teve Check-in por <nome> às <hora>" (horário da Bahia). */
export function alreadyCheckedInMessage(name: string, at: string | null): string {
  const when = formatBahiaDateTime(at);
  return `Este agendamento já teve Check-in por ${name}${when ? ` em ${when}` : ""}. Nada foi gravado: atualize a lista.`;
}

export interface AdminData {
  events: AdminEvent[];
  appointments: AdminAppointment[];
}

const EVENT_FIELDS: readonly EventFormField[] = [
  "municipality",
  "locationName",
  "address",
  "eventDate",
  "startTime",
  "endTime",
  "notes",
];

function fail<F extends string>(message: string, fieldErrors: Partial<Record<F, string>> = {}) {
  return { ok: false as const, message, fieldErrors };
}

function remoteMessage(kind: RemoteFailureKind): string {
  if (kind === "retryable") return ADMIN_MESSAGES.offline;
  if (kind === "rejected") return ADMIN_MESSAGES.rejected;
  return ADMIN_MESSAGES.generic;
}


export interface AdminServiceOptions {
  /** Papel de quem está logado: Operador não tem as ações do Gestor. */
  role: StaffRole;
  now?: () => Date;
}

/**
 * Painel ARISBA: tudo online, direto no Supabase com RLS (`is_arisba_staff()`
 * para Agendamentos/Check-in, `is_arisba_admin()` para escrita de RIs).
 * Nada é guardado no aparelho (dados de terceiros).
 * As travas por papel aqui só evitam a ida ao servidor; a regra de verdade é o RLS.
 */
export class AdminService {
  readonly permissions: StaffPermissions;

  constructor(
    private readonly repository: AdminRemoteRepository,
    private readonly options: AdminServiceOptions,
  ) {
    this.permissions = staffPermissions(options.role);
  }

  today(): string {
    return todayInBahia(this.options.now?.() ?? new Date());
  }

  async load(): Promise<AdminResult<AdminData>> {
    const [events, appointments] = await Promise.all([
      this.repository.listEvents(),
      this.repository.listAppointments(),
    ]);
    if (!events.ok) return fail(remoteMessage(events.kind));
    if (!appointments.ok) return fail(remoteMessage(appointments.kind));
    return { ok: true, data: { events: events.data, appointments: appointments.data } };
  }

  /**
   * Valida o formulário de RI com o schema do domínio. Horários do banco
   * (`HH:MM:SS`) são normalizados para `HH:MM`. Data no passado é recusada na
   * criação e quando a edição muda a data.
   */
  validateEvent(
    values: EventFormValues,
    previousDate?: string,
  ): AdminResult<ReceivingEventPayload, EventFormField> {
    const parsed = createReceivingEventSchema.safeParse({
      ...values,
      startTime: formatTime(values.startTime),
      endTime: formatTime(values.endTime),
    });
    if (!parsed.success) {
      const fieldErrors: Partial<Record<EventFormField, string>> = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (typeof field === "string" && (EVENT_FIELDS as readonly string[]).includes(field)) {
          fieldErrors[field as EventFormField] ??= issue.message;
        }
      }
      // Vazio no seletor/campo de data: a mensagem genérica do domínio ("ao menos 2
      // caracteres", "use AAAA-MM-DD") não faz sentido para quem escolhe numa lista.
      if (fieldErrors.municipality && values.municipality.trim() === "") {
        fieldErrors.municipality = ADMIN_MESSAGES.municipalityRequired;
      }
      if (fieldErrors.eventDate && values.eventDate.trim() === "") {
        fieldErrors.eventDate = ADMIN_MESSAGES.eventDateRequired;
      }
      return fail(ADMIN_MESSAGES.invalidForm, fieldErrors);
    }

    const event = parsed.data;
    const dateChanged = previousDate === undefined || event.eventDate !== previousDate;
    if (dateChanged && event.eventDate < this.today()) {
      return fail<EventFormField>(ADMIN_MESSAGES.eventPast, { eventDate: ADMIN_MESSAGES.eventPast });
    }

    return {
      ok: true,
      data: {
        municipality: event.municipality,
        location_name: event.locationName,
        address: event.address,
        event_date: event.eventDate,
        start_time: event.startTime,
        end_time: event.endTime,
        notes: event.notes ?? null,
      },
    };
  }

  async createEvent(values: EventFormValues): Promise<AdminResult<AdminEvent, EventFormField>> {
    if (!this.permissions.manageEvents) return fail(ADMIN_MESSAGES.managerOnly);
    const payload = this.validateEvent(values);
    if (!payload.ok) return payload;
    const result = await this.repository.insertEvent(payload.data);
    return result.ok ? { ok: true, data: result.data } : fail(remoteMessage(result.kind));
  }

  async updateEvent(current: AdminEvent, values: EventFormValues): Promise<AdminResult<AdminEvent, EventFormField>> {
    if (!this.permissions.manageEvents) return fail(ADMIN_MESSAGES.managerOnly);
    const payload = this.validateEvent(values, current.event_date);
    if (!payload.ok) return payload;
    const result = await this.repository.updateEvent(current.id, payload.data);
    if (!result.ok) return fail(remoteMessage(result.kind));
    return result.data ? { ok: true, data: result.data } : fail(ADMIN_MESSAGES.eventMissing);
  }

  /** Desativa (`is_active = false`) ou reativa. Nunca apaga: a FK dos agendamentos é `ON DELETE RESTRICT`. */
  async setEventActive(event: AdminEvent, active: boolean): Promise<AdminResult<AdminEvent>> {
    if (!this.permissions.manageEvents) return fail(ADMIN_MESSAGES.managerOnly);
    const result = await this.repository.updateEvent(event.id, { is_active: active });
    if (!result.ok) return fail(remoteMessage(result.kind));
    return result.data ? { ok: true, data: result.data } : fail(ADMIN_MESSAGES.eventMissing);
  }

  /**
   * Check-in pela RPC: o servidor confere de novo, emite o Comprovante (número e
   * código) e marca o Agendamento, tudo ou nada. A previsão do Produtor não muda.
   */
  async checkIn(appointment: AdminAppointment, input: CheckInInput): Promise<AdminResult<CheckInDone, CheckInField>> {
    if (appointment.status !== "scheduled") return fail(ADMIN_MESSAGES.notScheduled);

    const lines = receivedLinesSchema.safeParse(input.lines);
    if (!lines.success) {
      const message = lines.error.issues[0]?.message ?? ADMIN_MESSAGES.invalidForm;
      return fail<CheckInField>(message, { lines: message });
    }
    const carrierName = input.carrierName.trim();
    const carrierDocument = input.carrierDocument.trim();
    if (carrierName === "" && carrierDocument !== "") {
      return fail<CheckInField>(ADMIN_MESSAGES.carrierNameRequired, { carrier: ADMIN_MESSAGES.carrierNameRequired });
    }
    if (carrierName !== "" && (carrierName.length < 2 || carrierName.length > 120)) {
      return fail<CheckInField>(ADMIN_MESSAGES.carrierNameLength, { carrier: ADMIN_MESSAGES.carrierNameLength });
    }
    if (carrierDocument !== "" && (carrierDocument.length < 3 || carrierDocument.length > 30)) {
      return fail<CheckInField>(ADMIN_MESSAGES.carrierDocumentLength, { carrier: ADMIN_MESSAGES.carrierDocumentLength });
    }
    const notes = input.notes.trim();
    if (notes.length > 500) return fail<CheckInField>(ADMIN_MESSAGES.notesTooLong, { notes: ADMIN_MESSAGES.notesTooLong });

    const signatureErrors: Partial<Record<CheckInField, string>> = {};
    const receivedProblem = signatureProblem(input.receivedSignature);
    if (receivedProblem) signatureErrors.receivedSignature = SIGNATURE_MESSAGES[receivedProblem];
    const deliveredProblem = signatureProblem(input.deliveredSignature);
    if (deliveredProblem) signatureErrors.deliveredSignature = SIGNATURE_MESSAGES[deliveredProblem];
    if (receivedProblem || deliveredProblem) {
      return fail<CheckInField>("Faltam as assinaturas de quem entregou e de quem recebeu.", signatureErrors);
    }

    const result = await this.repository.checkIn(appointment.id, {
      lines: lines.data as ReceivedLine[],
      carrierName: carrierName === "" ? null : carrierName,
      carrierDocument: carrierDocument === "" ? null : carrierDocument,
      notes: notes === "" ? null : notes,
      receivedSignature: input.receivedSignature.trim(),
      deliveredSignature: input.deliveredSignature.trim(),
    });
    if (!result.ok) {
      return fail(result.kind === "retryable" ? ADMIN_MESSAGES.checkInNoConnection : remoteMessage(result.kind));
    }
    const rpc = result.data;
    if (!rpc.ok) {
      if (rpc.reason === "already_checked_in") return fail(alreadyCheckedInMessage(rpc.checkedInByName, rpc.checkedInAt));
      if (rpc.reason === "invalid") return fail<CheckInField>(rpc.message, { lines: rpc.message });
      return fail(ADMIN_MESSAGES.appointmentChanged);
    }
    const updated = await this.reload(appointment, { status: "checked_in" });
    return { ok: true, data: { appointment: updated, receiptNumber: rpc.receiptNumber } };
  }

  /** Desfaz pela RPC: o Comprovante válido fica cancelado (quem e quando) e o Agendamento volta a Agendado. */
  async undoCheckIn(appointment: AdminAppointment): Promise<AdminResult<UndoDone>> {
    if (appointment.status !== "checked_in") return fail(ADMIN_MESSAGES.notCheckedIn);
    const result = await this.repository.undoCheckIn(appointment.id);
    if (!result.ok) return fail(remoteMessage(result.kind));
    if (!result.data.ok) return fail(ADMIN_MESSAGES.appointmentChanged);
    const updated = await this.reload(appointment, {
      status: "scheduled",
      checked_in_at: null,
      checked_in_by: null,
      receipts: appointment.receipts.map((receipt) =>
        receipt.status === "valid" ? { ...receipt, status: "cancelled" as const } : receipt,
      ),
    });
    return { ok: true, data: { appointment: updated, cancelledReceiptNumber: result.data.cancelledReceiptNumber } };
  }

  /** Relê do servidor depois de uma RPC; se a leitura falhar, aplica o que já se sabe (a lista atualiza depois). */
  private async reload(appointment: AdminAppointment, fallback: Partial<AdminAppointment>): Promise<AdminAppointment> {
    const fresh = await this.repository.getAppointment(appointment.id);
    return fresh.ok && fresh.data ? fresh.data : { ...appointment, ...fallback };
  }

  /** Só Gestor (o trigger do banco também barra o Operador). */
  async cancelAppointment(appointment: AdminAppointment): Promise<AdminResult<AdminAppointment>> {
    if (!this.permissions.cancelAppointments) return fail(ADMIN_MESSAGES.managerOnly);
    if (appointment.status !== "scheduled") return fail(ADMIN_MESSAGES.notScheduled);
    return this.changeAppointment(appointment, "scheduled", { status: "cancelled" });
  }

  /** Planilha Excel (.xlsx) dos agendamentos filtrados. Só Gestor: traz telefone dos Produtores. */
  exportAppointmentsXlsx(
    appointments: readonly AdminAppointment[],
  ): AdminResult<{ content: Uint8Array<ArrayBuffer>; filename: string }> {
    if (!this.permissions.exportSpreadsheet) return fail(ADMIN_MESSAGES.managerOnly);
    if (appointments.length === 0) return fail(ADMIN_MESSAGES.nothingToExport);
    return {
      ok: true,
      data: { content: buildAppointmentsXlsx(appointments), filename: appointmentsExportFilename(this.today()) },
    };
  }

  private async changeAppointment<F extends string>(
    appointment: AdminAppointment,
    expectedStatus: AdminAppointment["status"],
    patch: Parameters<AdminRemoteRepository["updateAppointment"]>[2],
  ): Promise<AdminResult<AdminAppointment, F>> {
    const result = await this.repository.updateAppointment(appointment.id, expectedStatus, patch);
    if (!result.ok) return fail(remoteMessage(result.kind));
    return result.data ? { ok: true, data: result.data } : fail(ADMIN_MESSAGES.appointmentChanged);
  }
}
