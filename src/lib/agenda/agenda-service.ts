import { checkAppointmentDate, type AppointmentDateFailure } from "@/domain/appointments";
import { CPF_CNPJ_MESSAGES, parseCpfCnpj, type CpfCnpjKind } from "@/domain/cpf-cnpj";
import { todayInBahia } from "@/domain/deadlines";
import { createAppointmentSchema, type CreateAppointmentInput } from "@/domain/schemas";
import type { Tables } from "@/lib/database.types";
import {
  getLocalAppointment,
  getMeta,
  listCachedReceivingEvents,
  listLocalAppointments,
  putLocalAppointment,
  replaceCachedReceivingEvents,
  replaceLocalAppointments,
  setMeta,
  type LocalAppointment,
} from "@/lib/offline/db";
import type { AgendaRemoteRepository } from "./agenda-repository";
import { FIXED_UNIT, type FixedUnitInfo } from "./fixed-unit";

export const AGENDA_MESSAGES = {
  offline: "Sem internet agora. Agendar e cancelar precisam de conexão: tente quando tiver sinal.",
  unavailable: "Este recebimento não está mais disponível. Atualize a agenda e escolha outra data.",
  duplicate: "Você já tem um agendamento ativo neste recebimento.",
  alreadyChanged: "Este agendamento não pode mais ser cancelado (já foi entregue ou cancelado).",
  generic: "Não foi possível concluir agora. Tente novamente em instantes.",
  cpfCnpjRequired: "Para agendar, informe seu CPF ou CNPJ (o mesmo da nota fiscal). Só é pedido uma vez.",
  cpfCnpjNotSaved: "Não foi possível salvar seu CPF/CNPJ agora. Tente novamente em instantes.",
} as const;

const DATE_MESSAGES: Record<AppointmentDateFailure, string> = {
  past: "Escolha hoje ou uma data futura.",
  event_date_mismatch: "A entrega precisa ser no dia do recebimento escolhido.",
  event_past: "Este recebimento já aconteceu. Escolha outro.",
  fixed_unit_closed: "A Unidade Fixa não recebe neste dia da semana. Escolha outro dia.",
};

const PROFILE_MUNICIPALITY_META_KEY = "profile_municipality";
/** Só o "já tem / não tem": o número do CPF/CNPJ não fica guardado no aparelho. */
const PROFILE_HAS_CPF_CNPJ_META_KEY = "profile_has_cpf_cnpj";

export type AppointmentFormField = "destination" | "scheduledDate" | "volumes" | "notes" | "cpfCnpj";

/** CPF/CNPJ digitado no formulário, com a opção escolhida (CPF ou CNPJ). */
export interface CpfCnpjInput {
  kind: CpfCnpjKind;
  value: string;
}

export type AgendaActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; message: string; fieldErrors: Partial<Record<AppointmentFormField, string>> };

export interface RefreshReport {
  /** Tudo atualizado do servidor. */
  ok: boolean;
  /** Alguma parte falhou por falta de rede/sessão (cache local mantido). */
  offline: boolean;
}

export interface AgendaServiceOptions {
  now?: () => Date;
  fixedUnit?: FixedUnitInfo;
}

function fail(
  message: string,
  fieldErrors: Partial<Record<AppointmentFormField, string>> = {},
): { ok: false; message: string; fieldErrors: Partial<Record<AppointmentFormField, string>> } {
  return { ok: false, message, fieldErrors };
}

/**
 * Agenda do produtor: leitura offline-first (RIs e agendamentos no IndexedDB)
 * e escrita online (agendar/cancelar dependem do estado atual do RI no servidor).
 */
export class AgendaService {
  constructor(
    private readonly repository: AgendaRemoteRepository,
    private readonly options: AgendaServiceOptions = {},
  ) {}

  today(): string {
    return todayInBahia(this.options.now?.() ?? new Date());
  }

  private get fixedUnit(): FixedUnitInfo {
    return this.options.fixedUnit ?? FIXED_UNIT;
  }

  /** Baixa RIs futuros, agendamentos e dados do perfil; mantém o cache se falhar. */
  async refresh(userId: string): Promise<RefreshReport> {
    const [events, appointments, profile] = await Promise.all([
      this.repository.listUpcomingEvents(this.today()),
      this.repository.listMyAppointments(userId),
      this.repository.getMyProfile(userId),
    ]);
    if (events.ok) await replaceCachedReceivingEvents(events.data);
    if (appointments.ok) await replaceLocalAppointments(userId, appointments.data);
    if (profile.ok) {
      if (profile.data.municipality) await setMeta(PROFILE_MUNICIPALITY_META_KEY, profile.data.municipality);
      await setMeta(PROFILE_HAS_CPF_CNPJ_META_KEY, profile.data.hasCpfCnpj);
    }

    const results = [events, appointments, profile];
    return {
      ok: results.every((result) => result.ok),
      offline: results.some((result) => !result.ok && result.kind === "retryable"),
    };
  }

  /** RIs ativos de hoje em diante, por data e horário (do cache local). */
  async listUpcomingEvents(): Promise<Tables<"receiving_events">[]> {
    const today = this.today();
    const events = await listCachedReceivingEvents();
    return events
      .filter((event) => event.is_active && event.event_date >= today)
      .sort((a, b) => a.event_date.localeCompare(b.event_date) || a.start_time.localeCompare(b.start_time));
  }

  listMyAppointments(userId: string): Promise<LocalAppointment[]> {
    return listLocalAppointments(userId);
  }

  async preferredMunicipality(): Promise<string | null> {
    return (await getMeta<string>(PROFILE_MUNICIPALITY_META_KEY).catch(() => undefined)) ?? null;
  }

  /** O formulário pede CPF/CNPJ? Sem informação (nunca sincronizou), pede. */
  async needsCpfCnpj(): Promise<boolean> {
    return (await getMeta<boolean>(PROFILE_HAS_CPF_CNPJ_META_KEY).catch(() => undefined)) !== true;
  }

  /**
   * Agenda. Se o perfil ainda não tem CPF/CNPJ, `cpfCnpj` é obrigatório: é
   * conferido offline, salvo no perfil e só então o agendamento é enviado.
   */
  async createAppointment(
    userId: string,
    input: CreateAppointmentInput,
    cpfCnpj?: CpfCnpjInput,
  ): Promise<AgendaActionResult<LocalAppointment>> {
    const typedCpfCnpj = cpfCnpj?.value.trim() ?? "";
    let cpfCnpjDigits: string | null = null;
    if (cpfCnpj && typedCpfCnpj !== "") {
      const parsedCpfCnpj = parseCpfCnpj(typedCpfCnpj, cpfCnpj.kind);
      if (!parsedCpfCnpj.ok) {
        const message = CPF_CNPJ_MESSAGES[parsedCpfCnpj.reason];
        return fail(message, { cpfCnpj: message });
      }
      cpfCnpjDigits = parsedCpfCnpj.digits;
    } else if (await this.needsCpfCnpj()) {
      return fail(AGENDA_MESSAGES.cpfCnpjRequired, { cpfCnpj: CPF_CNPJ_MESSAGES.empty });
    }

    const parsed = createAppointmentSchema.safeParse(input);
    if (!parsed.success) {
      const fieldErrors: Partial<Record<AppointmentFormField, string>> = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === "destination" || field === "scheduledDate" || field === "volumes" || field === "notes") {
          fieldErrors[field] ??= issue.message;
        }
      }
      return fail("Revise os campos destacados.", fieldErrors);
    }

    const { destination, scheduledDate, volumes, notes } = parsed.data;
    let eventDate: string | null = null;

    if (destination.type === "receiving_event") {
      const event = (await listCachedReceivingEvents()).find((item) => item.id === destination.receivingEventId);
      if (!event || !event.is_active) return fail(AGENDA_MESSAGES.unavailable, { destination: AGENDA_MESSAGES.unavailable });
      eventDate = event.event_date;

      const duplicate = (await listLocalAppointments(userId)).some(
        (item) => item.receiving_event_id === event.id && item.status === "scheduled",
      );
      if (duplicate) return fail(AGENDA_MESSAGES.duplicate, { destination: AGENDA_MESSAGES.duplicate });
    }

    const dateCheck = checkAppointmentDate({
      destination: destination.type,
      scheduledDate,
      today: this.today(),
      eventDate,
      fixedUnitOpenWeekdays: this.fixedUnit.openWeekdays,
    });
    if (!dateCheck.ok) {
      const message = DATE_MESSAGES[dateCheck.reason];
      return fail(message, { scheduledDate: message });
    }

    if (cpfCnpjDigits) {
      const saved = await this.repository.saveMyCpfCnpj(userId, cpfCnpjDigits);
      if (!saved.ok) {
        return fail(saved.kind === "retryable" ? AGENDA_MESSAGES.offline : AGENDA_MESSAGES.cpfCnpjNotSaved);
      }
      if (!saved.data) return fail(AGENDA_MESSAGES.cpfCnpjNotSaved);
      await setMeta(PROFILE_HAS_CPF_CNPJ_META_KEY, true);
    }

    const result = await this.repository.insertAppointment({
      id: crypto.randomUUID(),
      user_id: userId,
      destination_type: destination.type,
      receiving_event_id: destination.type === "receiving_event" ? destination.receivingEventId : null,
      scheduled_date: scheduledDate,
      vol_lavaveis: volumes.lavaveis,
      vol_nao_lavaveis: volumes.nao_lavaveis,
      vol_tampas_secundarias: volumes.tampas_secundarias,
      notes: notes ?? null,
    });

    if (!result.ok) {
      if (result.kind === "retryable") return fail(AGENDA_MESSAGES.offline);
      if (result.kind === "rejected") {
        // O banco também recusa sem CPF/CNPJ no perfil (ex.: apagado em outro aparelho).
        const profile = await this.repository.getMyProfile(userId);
        if (profile.ok && !profile.data.hasCpfCnpj) {
          await setMeta(PROFILE_HAS_CPF_CNPJ_META_KEY, false);
          return fail(AGENDA_MESSAGES.cpfCnpjRequired, { cpfCnpj: CPF_CNPJ_MESSAGES.empty });
        }
        return fail(AGENDA_MESSAGES.unavailable, { destination: AGENDA_MESSAGES.unavailable });
      }
      return fail(AGENDA_MESSAGES.generic);
    }

    await putLocalAppointment(result.data);
    return { ok: true, data: result.data };
  }

  /** Cancela (`scheduled → cancelled`). Só agendamentos ainda agendados. */
  async cancelAppointment(id: string): Promise<AgendaActionResult<LocalAppointment>> {
    const local = await getLocalAppointment(id);
    if (!local || local.status !== "scheduled") return fail(AGENDA_MESSAGES.alreadyChanged);

    const result = await this.repository.cancelAppointment(id);
    if (!result.ok) return fail(result.kind === "retryable" ? AGENDA_MESSAGES.offline : AGENDA_MESSAGES.generic);
    if (result.data === null) return fail(AGENDA_MESSAGES.alreadyChanged);

    await putLocalAppointment(result.data);
    return { ok: true, data: result.data };
  }
}
