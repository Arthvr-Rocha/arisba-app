"use client";

import { useState, type FormEvent } from "react";
import { PackagingIcon } from "@/components/packaging-icon";
import { totalVolume } from "@/domain/appointments";
import { CpfCnpjField } from "@/components/cpf-cnpj-field";
import { readCpfCnpjKind } from "@/domain/cpf-cnpj";
import type { CreateAppointmentInput } from "@/domain/schemas";
import type { PackagingCategory, PackagingVolumes } from "@/domain/types";
import { formatTime, formatWeekdayDate } from "@/lib/agenda/agenda-view";
import type { AgendaActionResult, AppointmentFormField, CpfCnpjInput } from "@/lib/agenda/agenda-service";
import type { Tables } from "@/lib/database.types";
import type { LocalAppointment } from "@/lib/offline/db";
import { useOnlineStatus } from "@/lib/offline/use-online-status";

export type AppointmentTarget = { kind: "event"; event: Tables<"receiving_events"> } | { kind: "fixed_unit"; name: string; openingHours: string | null };

const CATEGORIES: { key: PackagingCategory; label: string; hint: string }[] = [
  {
    key: "lavaveis",
    label: "Embalagens laváveis",
    hint: "Rígidas, com tríplice lavagem ou lavagem sob pressão e fundo furado.",
  },
  {
    key: "nao_lavaveis",
    label: "Não laváveis",
    hint: "Sacos, flexíveis e embalagens contaminadas (sem lavar, em embalagem de resgate).",
  },
  {
    key: "tampas_secundarias",
    label: "Tampas e embalagens secundárias",
    hint: "Tampas separadas e caixas de papelão limpas.",
  },
];

const MAX_PER_CATEGORY = 9999;

const inputClass =
  "min-h-12 w-full rounded-lg border-2 border-neutral-700 bg-white px-3 text-lg text-neutral-950 " +
  "focus:border-green-800 focus:outline-none focus:ring-2 focus:ring-green-800/40 aria-[invalid=true]:border-red-700";
const stepButton =
  "flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border-2 border-neutral-800 text-2xl font-bold " +
  "text-neutral-950 hover:bg-neutral-100 focus:outline-none focus:ring-4 focus:ring-neutral-800/30 disabled:opacity-40";

function clamp(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(MAX_PER_CATEGORY, Math.max(0, Math.trunc(value)));
}

interface AppointmentFormProps {
  target: AppointmentTarget;
  today: string;
  /** Perfil sem CPF/CNPJ: pede o campo (só no primeiro agendamento). */
  askCpfCnpj: boolean;
  onSubmit: (input: CreateAppointmentInput, cpfCnpj?: CpfCnpjInput) => Promise<AgendaActionResult<LocalAppointment>>;
  onDone: (appointment: LocalAppointment) => void;
  onCancel: () => void;
}

/** Agendamento de entrega: volumes por categoria + data (fixa no RI, escolhida na Unidade Fixa). */
export function AppointmentForm({ target, today, askCpfCnpj, onSubmit, onDone, onCancel }: AppointmentFormProps) {
  const online = useOnlineStatus();
  const [volumes, setVolumes] = useState<PackagingVolumes>({ lavaveis: 0, nao_lavaveis: 0, tampas_secundarias: 0 });
  const [errors, setErrors] = useState<Partial<Record<AppointmentFormField, string>>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const total = totalVolume(volumes);

  function setVolume(key: PackagingCategory, value: number) {
    setVolumes((current) => ({ ...current, [key]: clamp(value) }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const scheduledDate =
      target.kind === "event" ? target.event.event_date : String(form.get("scheduledDate") ?? "");
    const input: CreateAppointmentInput = {
      destination:
        target.kind === "event"
          ? { type: "receiving_event", receivingEventId: target.event.id }
          : { type: "fixed_unit" },
      scheduledDate,
      volumes,
      notes: String(form.get("notes") ?? ""),
    };

    setSaving(true);
    setMessage(null);
    try {
      const cpfCnpj: CpfCnpjInput | undefined =
        askCpfCnpj || errors.cpfCnpj
          ? { kind: readCpfCnpjKind(form.get("cpfCnpjKind")), value: String(form.get("cpfCnpj") ?? "") }
          : undefined;
      const result = await onSubmit(input, cpfCnpj);
      if (result.ok) {
        onDone(result.data);
        return;
      }
      setErrors(result.fieldErrors);
      setMessage(result.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="agendar-titulo" className="flex flex-col gap-4 rounded-xl border-2 border-green-800 bg-white p-4">
      <div className="flex flex-col gap-1">
        <h2 id="agendar-titulo" className="text-xl font-bold text-neutral-950">
          Agendar entrega
        </h2>
        {target.kind === "event" ? (
          <p className="text-base text-neutral-900">
            <strong>{target.event.location_name}</strong> ({target.event.municipality})
            <br />
            {formatWeekdayDate(target.event.event_date)}, {formatTime(target.event.start_time)} às{" "}
            {formatTime(target.event.end_time)}
          </p>
        ) : (
          <p className="text-base text-neutral-900">
            <strong>{target.name}</strong>
            {target.openingHours && (
              <>
                <br />
                {target.openingHours}
              </>
            )}
          </p>
        )}
      </div>

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        {target.kind === "fixed_unit" && (
          <label className="flex flex-col gap-1 text-base font-semibold text-neutral-950">
            Dia da entrega
            <input
              name="scheduledDate"
              type="date"
              required
              min={today}
              aria-invalid={errors.scheduledDate ? true : undefined}
              aria-describedby="erro-data-agendamento"
              className={inputClass}
            />
            {target.openingHours && (
              <span className="text-sm font-normal text-neutral-800">Atendimento: {target.openingHours}.</span>
            )}
          </label>
        )}
        {errors.scheduledDate && (
          <p id="erro-data-agendamento" className="text-sm font-semibold text-red-800">
            {errors.scheduledDate}
          </p>
        )}

        <fieldset className="flex flex-col gap-3">
          <legend className="pb-1 text-base font-semibold text-neutral-950">Quantas embalagens você vai levar?</legend>
          {CATEGORIES.map(({ key, label, hint }) => (
            <div key={key} className="flex flex-col gap-2 rounded-lg border-2 border-neutral-200 p-3">
              <div className="flex items-start gap-3">
                <PackagingIcon category={key} />
                <label htmlFor={`vol-${key}`} className="flex flex-col">
                  <span className="text-base font-bold text-neutral-950">{label}</span>
                  <span className="text-sm text-neutral-800">{hint}</span>
                </label>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label={`Diminuir ${label}`}
                  onClick={() => setVolume(key, volumes[key] - 1)}
                  disabled={volumes[key] === 0}
                  className={stepButton}
                >
                  −
                </button>
                <input
                  id={`vol-${key}`}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={MAX_PER_CATEGORY}
                  value={volumes[key]}
                  onChange={(event) => setVolume(key, Number(event.target.value))}
                  className={`${inputClass} text-center text-xl font-bold`}
                />
                <button
                  type="button"
                  aria-label={`Aumentar ${label}`}
                  onClick={() => setVolume(key, volumes[key] + 1)}
                  className={stepButton}
                >
                  +
                </button>
              </div>
            </div>
          ))}
          <p className="text-base font-semibold text-neutral-950" aria-live="polite">
            Total: {total} embalagens
          </p>
          {errors.volumes && <p className="text-sm font-semibold text-red-800">{errors.volumes}</p>}
        </fieldset>

        {(askCpfCnpj || errors.cpfCnpj) && (
          <div className="rounded-lg border-2 border-green-800 bg-green-50 p-3">
            <CpfCnpjField
              defaultKind="cpf"
              legend="Seu CPF ou CNPJ"
              hint="O mesmo da nota fiscal. Vai no seu comprovante de devolução. Só pedimos uma vez; depois dá para corrigir em Meus dados."
              error={errors.cpfCnpj}
            />
          </div>
        )}

        <label className="flex flex-col gap-1 text-base font-semibold text-neutral-950">
          Observação (opcional)
          <textarea name="notes" maxLength={500} rows={2} className={`${inputClass} py-2`} />
        </label>

        {!online && (
          <p role="status" className="rounded-lg border-2 border-amber-600 bg-amber-50 p-3 text-base text-neutral-950">
            Sem internet: o agendamento precisa de conexão para confirmar a vaga.
          </p>
        )}
        {message && !Object.values(errors).includes(message) && (
          <p role="alert" className="rounded-lg border-2 border-red-700 bg-red-50 p-3 text-base text-red-900">
            {message}
          </p>
        )}

        <button
          type="submit"
          disabled={saving || !online || total === 0}
          className="min-h-12 w-full rounded-full bg-green-800 px-4 text-lg font-semibold text-white hover:bg-green-900 focus:outline-none focus:ring-4 focus:ring-green-800/40 disabled:opacity-60"
        >
          {saving ? "Agendando…" : "Confirmar agendamento"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-12 w-full rounded-lg border-2 border-neutral-800 px-4 text-lg font-semibold text-neutral-950 hover:bg-neutral-100 focus:outline-none focus:ring-4 focus:ring-neutral-800/30"
        >
          Voltar
        </button>
      </form>
    </section>
  );
}
