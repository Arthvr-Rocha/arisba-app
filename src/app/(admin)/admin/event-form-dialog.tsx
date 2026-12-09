"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useConfirmDialog } from "@/components/confirm-dialog";
import { BAHIA_MUNICIPALITIES } from "@/domain/bahia-municipalities";
import type { AdminService, EventFormField } from "@/lib/admin/admin-service";
import { CEP_MESSAGES, cepDigits, cepToForm, formatCep, lookupCep, nextAddress } from "@/lib/admin/cep";
import type { AdminAppointment, AdminEvent } from "@/lib/admin/admin-types";
import {
  EMPTY_EVENT_FORM,
  eventToFormValues,
  scheduledAffectedByDateChange,
  type EventFormValues,
} from "@/lib/admin/admin-view";
import { formatIsoDateBR } from "@/lib/nfe/deadline-view";
import { AdminDialog, FieldError, Notice, inputClass, labelClass, primaryButton, secondaryButton } from "./admin-ui";
import { MunicipalityPicker } from "@/components/municipality-picker";

interface EventFormDialogProps {
  service: AdminService;
  /** `null` = novo RI. */
  event: AdminEvent | null;
  appointments: readonly AdminAppointment[];
  today: string;
  online: boolean;
  onSaved: (event: AdminEvent) => void;
  onClose: () => void;
}

type TextField = { key: Exclude<EventFormField, "notes" | "municipality">; label: string; type: "text" | "date" | "time" };

const LOCATION_FIELD: TextField = { key: "locationName", label: "Nome do local", type: "text" };
const ADDRESS_FIELD: TextField = { key: "address", label: "Endereço", type: "text" };
const SCHEDULE_FIELDS: TextField[] = [
  { key: "eventDate", label: "Data", type: "date" },
  { key: "startTime", label: "Início", type: "time" },
  { key: "endTime", label: "Término", type: "time" },
];

type CepStatus = { tone: "neutral" | "error" | "success"; text: string };

const CEP_TONE_CLASS: Record<CepStatus["tone"], string> = {
  neutral: "text-neutral-800",
  error: "font-semibold text-red-800",
  success: "font-semibold text-green-800",
};

/** Criar ou editar RI (validação do domínio no `AdminService`). */
export function EventFormDialog({ service, event, appointments, today, online, onSaved, onClose }: EventFormDialogProps) {
  const [values, setValues] = useState<EventFormValues>(() => (event ? eventToFormValues(event) : EMPTY_EVENT_FORM));
  const [errors, setErrors] = useState<Partial<Record<EventFormField, string>>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { confirm, dialog } = useConfirmDialog();
  const baseId = useId();
  const [cep, setCep] = useState("");
  const [cepStatus, setCepStatus] = useState<CepStatus | null>(null);
  const cepRequest = useRef<AbortController | null>(null);
  /** Rua que o último CEP escreveu no endereço (para um CEP geral poder apagá-la). */
  const cepStreet = useRef<string | null>(null);
  const addressRef = useRef<HTMLInputElement>(null);

  // Fechou a janela no meio da busca: cancela o pedido ao ViaCEP.
  useEffect(() => () => cepRequest.current?.abort(), []);

  function handleCepChange(raw: string) {
    const formatted = formatCep(raw);
    setCep(formatted);
    cepRequest.current?.abort();
    cepRequest.current = null;
    if (cepDigits(formatted).length === 8) void searchCep(formatted);
    else setCepStatus(null);
  }

  /** Busca o CEP e preenche município + endereço; o cursor para logo após a rua (falta o número). */
  async function searchCep(value: string) {
    if (!online) {
      setCepStatus({ tone: "error", text: CEP_MESSAGES.offline });
      return;
    }
    cepRequest.current?.abort(); // nunca duas buscas ao mesmo tempo
    const controller = new AbortController();
    cepRequest.current = controller;
    setCepStatus({ tone: "neutral", text: CEP_MESSAGES.searching });
    const result = await lookupCep(value, { signal: controller.signal });
    if (controller.signal.aborted) return; // o CEP mudou enquanto buscava
    cepRequest.current = null;

    if (!result.ok) {
      if (result.reason !== "aborted") setCepStatus({ tone: "error", text: CEP_MESSAGES[result.reason] });
      return;
    }
    const fill = cepToForm(result.address, BAHIA_MUNICIPALITIES);
    if (fill.kind === "outside_bahia") {
      setCepStatus({ tone: "error", text: fill.message });
      return;
    }
    const previousStreet = cepStreet.current;
    cepStreet.current = fill.address ? fill.address.slice(0, fill.cursor) : null;
    setValues((current) => ({
      ...current,
      municipality: fill.municipality ?? current.municipality,
      address: nextAddress(current.address, fill, previousStreet),
    }));
    setErrors((current) => ({
      ...current,
      ...(fill.municipality ? { municipality: undefined } : {}),
      ...(fill.address ? { address: undefined } : {}),
    }));
    // Cidade fora da lista: o endereço entrou, mas o município precisa ser escolhido.
    setCepStatus({ tone: fill.municipality ? "success" : "error", text: fill.message });
    requestAnimationFrame(() => {
      const input = addressRef.current;
      if (!input) return;
      input.focus();
      const position = fill.address ? fill.cursor : input.value.length;
      input.setSelectionRange(position, position);
    });
  }

  async function handleSubmit(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    if (saving) return;
    setMessage(null);

    if (event) {
      // Valida antes de perguntar: data vazia ou no passado mostra o erro, não a confirmação.
      const check = service.validateEvent(values, event.event_date);
      if (!check.ok) {
        setErrors(check.fieldErrors);
        setMessage(check.message);
        return;
      }
      const affected = scheduledAffectedByDateChange(event, values.eventDate, appointments);
      if (affected > 0) {
        const proceed = await confirm({
          title: "Mudar a data deste RI?",
          message:
            `${affected} ${affected === 1 ? "agendamento continua registrado" : "agendamentos continuam registrados"} ` +
            `com a data original (${formatIsoDateBR(event.event_date)}). Avise os produtores ou, se preferir, ` +
            "desative este RI e abra um novo na data certa.",
          confirmLabel: "Mudar a data mesmo assim",
          cancelLabel: "Voltar",
        });
        if (!proceed) return;
      }
    }

    setSaving(true);
    const result = event ? await service.updateEvent(event, values) : await service.createEvent(values);
    setSaving(false);
    if (result.ok) {
      onSaved(result.data);
      return;
    }
    setErrors(result.fieldErrors);
    setMessage(result.message);
  }

  const set = (key: EventFormField) => (value: string) => {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };

  function renderField(field: TextField) {
    const id = `${baseId}-${field.key}`;
    const errorId = `${id}-erro`;
    const wide = field.key === "address" || field.key === "locationName";
    return (
      <label key={field.key} htmlFor={id} className={`${labelClass} ${wide ? "sm:col-span-2" : ""}`}>
        {field.label}
        <input
          ref={field.key === "address" ? addressRef : undefined}
          id={id}
          type={field.type}
          value={values[field.key]}
          min={field.key === "eventDate" && !event ? today : undefined}
          onChange={(change) => set(field.key)(change.target.value)}
          aria-invalid={errors[field.key] ? true : undefined}
          aria-describedby={errors[field.key] ? errorId : undefined}
          className={inputClass}
          required
        />
        <FieldError id={errorId} message={errors[field.key]} />
      </label>
    );
  }

  return (
    <AdminDialog title={event ? "Editar Recebimento Itinerante" : "Novo Recebimento Itinerante"} onClose={onClose}>
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* Fora de <label>: clique na lista não pode "ativar" o botão pelo rótulo. */}
          <div className="flex flex-col gap-1 sm:col-span-2">
            <label
              id={`${baseId}-municipality-rotulo`}
              htmlFor={`${baseId}-municipality`}
              className="text-base font-semibold text-neutral-950"
            >
              Município
            </label>
            <MunicipalityPicker
              id={`${baseId}-municipality`}
              labelId={`${baseId}-municipality-rotulo`}
              value={values.municipality}
              onChange={set("municipality")}
              invalid={Boolean(errors.municipality)}
              describedBy={errors.municipality ? `${baseId}-municipality-erro` : undefined}
            />
            <FieldError id={`${baseId}-municipality-erro`} message={errors.municipality} />
          </div>
          {renderField(LOCATION_FIELD)}
          <div className="flex flex-col gap-1 sm:col-span-2">
            <label htmlFor={`${baseId}-cep`} className="text-base font-semibold text-neutral-950">
              CEP <span className="font-normal text-neutral-800">(opcional)</span>
            </label>
            <input
              id={`${baseId}-cep`}
              type="text"
              inputMode="numeric"
              autoComplete="postal-code"
              placeholder="00000-000"
              value={cep}
              onChange={(change) => handleCepChange(change.target.value)}
              onKeyDown={(keyEvent) => {
                // Enter no CEP busca o endereço, não publica o RI. Busca em andamento ou
                // já preenchida: não repete (não sobrescreve o número já digitado).
                if (keyEvent.key !== "Enter") return;
                keyEvent.preventDefault();
                if (cepDigits(cep).length !== 8 || cepRequest.current || cepStatus?.tone === "success") return;
                void searchCep(cep);
              }}
              aria-describedby={`${baseId}-cep-status`}
              className={`${inputClass} sm:max-w-48`}
            />
            <p id={`${baseId}-cep-status`} aria-live="polite" className={`text-sm ${CEP_TONE_CLASS[cepStatus?.tone ?? "neutral"]}`}>
              {cepStatus?.text ?? CEP_MESSAGES.hint}
            </p>
          </div>
          {renderField(ADDRESS_FIELD)}
          {SCHEDULE_FIELDS.map(renderField)}
          <label htmlFor={`${baseId}-notes`} className={`${labelClass} sm:col-span-2`}>
            <span>
              Observações <span className="font-normal text-neutral-800">(opcional)</span>
            </span>
            <textarea
              id={`${baseId}-notes`}
              value={values.notes}
              onChange={(change) => set("notes")(change.target.value)}
              rows={3}
              maxLength={500}
              aria-invalid={errors.notes ? true : undefined}
              aria-describedby={errors.notes ? `${baseId}-notes-erro` : undefined}
              className={`${inputClass} py-2`}
            />
            <FieldError id={`${baseId}-notes-erro`} message={errors.notes} />
          </label>
        </div>

        {message && <Notice tone="error">{message}</Notice>}
        {!online && <Notice tone="info">Sem internet: salve quando a conexão voltar.</Notice>}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className={secondaryButton}>
            Voltar
          </button>
          <button type="submit" disabled={saving || !online} className={primaryButton}>
            {saving ? "Salvando…" : event ? "Salvar alterações" : "Publicar RI"}
          </button>
        </div>
      </form>
      {dialog}
    </AdminDialog>
  );
}
