"use client";

import { useId, useState, type FormEvent } from "react";
import { totalVolume } from "@/domain/appointments";
import type { PackagingCategory } from "@/domain/types";
import { parseVolumeInput, type AdminService, type CheckInField } from "@/lib/admin/admin-service";
import type { AdminAppointment } from "@/lib/admin/admin-types";
import { destinationOf } from "@/lib/admin/admin-view";
import { formatIsoDateBR } from "@/lib/nfe/deadline-view";
import { AdminDialog, FieldError, Notice, inputClass, labelClass, primaryButton, secondaryButton } from "./admin-ui";

const CATEGORIES: { key: PackagingCategory; label: string; column: "vol_lavaveis" | "vol_nao_lavaveis" | "vol_tampas_secundarias" }[] = [
  { key: "lavaveis", label: "Laváveis", column: "vol_lavaveis" },
  { key: "nao_lavaveis", label: "Não laváveis", column: "vol_nao_lavaveis" },
  { key: "tampas_secundarias", label: "Tampas / Secundárias", column: "vol_tampas_secundarias" },
];

interface CheckInDialogProps {
  service: AdminService;
  appointment: AdminAppointment;
  online: boolean;
  onDone: (appointment: AdminAppointment) => void;
  onClose: () => void;
}

/** Check-in no ato do recebimento: confere e ajusta os volumes realmente entregues. */
export function CheckInDialog({ service, appointment, online, onDone, onClose }: CheckInDialogProps) {
  const [texts, setTexts] = useState<Record<PackagingCategory, string>>(() => ({
    lavaveis: String(appointment.vol_lavaveis),
    nao_lavaveis: String(appointment.vol_nao_lavaveis),
    tampas_secundarias: String(appointment.vol_tampas_secundarias),
  }));
  const [notes, setNotes] = useState(appointment.notes ?? "");
  const [errors, setErrors] = useState<Partial<Record<CheckInField, string>>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const baseId = useId();

  const volumes = {
    lavaveis: parseVolumeInput(texts.lavaveis),
    nao_lavaveis: parseVolumeInput(texts.nao_lavaveis),
    tampas_secundarias: parseVolumeInput(texts.tampas_secundarias),
  };
  const total = totalVolume(volumes);
  const forecast = appointment.vol_lavaveis + appointment.vol_nao_lavaveis + appointment.vol_tampas_secundarias;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setMessage(null);
    const result = await service.checkIn(appointment, { volumes, notes });
    setSaving(false);
    if (result.ok) {
      onDone(result.data);
      return;
    }
    setErrors(result.fieldErrors);
    setMessage(result.message);
  }

  const producer = appointment.producer?.name || "Produtor sem nome";
  const volumesErrorId = `${baseId}-volumes-erro`;

  return (
    <AdminDialog title={`Check-in — ${producer}`} onClose={onClose}>
      <p className="text-base text-neutral-900">
        {destinationOf(appointment).label} · {formatIsoDateBR(appointment.scheduled_date)}
      </p>
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <fieldset className="flex flex-col gap-3" aria-describedby={errors.volumes ? volumesErrorId : undefined}>
          <legend className="mb-1 text-base font-semibold text-neutral-950">
            Embalagens entregues <span className="font-normal text-neutral-800">(previsto: {forecast})</span>
          </legend>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {CATEGORIES.map((category) => {
              const id = `${baseId}-${category.key}`;
              return (
                <label key={category.key} htmlFor={id} className={labelClass}>
                  {category.label}
                  <input
                    id={id}
                    // Texto + teclado numérico: com type="number" uma digitação inválida
                    // ("1O") chega vazia e contaria como 0; aqui ela vira erro de validação.
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoComplete="off"
                    value={texts[category.key]}
                    onChange={(change) => {
                      const value = change.target.value;
                      setTexts((current) => ({ ...current, [category.key]: value }));
                      setErrors((current) => ({ ...current, volumes: undefined }));
                    }}
                    onFocus={(focus) => focus.target.select()}
                    aria-invalid={errors.volumes ? true : undefined}
                    className={`${inputClass} text-lg`}
                  />
                  <span className="text-sm font-normal text-neutral-800">Previsto: {appointment[category.column]}</span>
                </label>
              );
            })}
          </div>
          <p className="text-base font-semibold text-neutral-950">
            Total entregue: {Number.isFinite(total) ? total : "—"}
          </p>
          <FieldError id={volumesErrorId} message={errors.volumes} />
        </fieldset>

        <label htmlFor={`${baseId}-notes`} className={labelClass}>
          <span>
            Observações <span className="font-normal text-neutral-800">(opcional)</span>
          </span>
          <textarea
            id={`${baseId}-notes`}
            value={notes}
            onChange={(change) => {
              setNotes(change.target.value);
              setErrors((current) => ({ ...current, notes: undefined }));
            }}
            rows={3}
            maxLength={500}
            aria-invalid={errors.notes ? true : undefined}
            className={`${inputClass} py-2`}
          />
          <FieldError id={`${baseId}-notes-erro`} message={errors.notes} />
        </label>

        {message && <Notice tone="error">{message}</Notice>}
        {!online && <Notice tone="info">Sem internet: o check-in precisa de conexão.</Notice>}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className={secondaryButton}>
            Voltar
          </button>
          <button type="submit" disabled={saving || !online} className={primaryButton}>
            {saving ? "Registrando…" : "Confirmar check-in"}
          </button>
        </div>
      </form>
    </AdminDialog>
  );
}
