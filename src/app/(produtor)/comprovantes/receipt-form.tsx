"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import type { CreateReceiptInput } from "@/domain/schemas";
import type { LocalAppointment, LocalReceipt } from "@/lib/offline/db";
import { useOnlineStatus } from "@/lib/offline/use-online-status";
import { prepareReceiptFile, type PreparedReceiptFile } from "@/lib/receipts/image-compression";
import type { ReceiptActionResult, ReceiptFormField } from "@/lib/receipts/receipts-service";
import { appointmentLabel, formatFileSize, linkableAppointments } from "@/lib/receipts/receipts-view";

const ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";

const inputClass =
  "min-h-12 w-full rounded-lg border-2 border-neutral-700 bg-white px-3 text-lg text-neutral-950 " +
  "focus:border-green-800 focus:outline-none focus:ring-2 focus:ring-green-800/40 aria-[invalid=true]:border-red-700";

interface ReceiptFormProps {
  today: string;
  appointments: readonly LocalAppointment[];
  fixedUnitName: string;
  onSubmit: (input: CreateReceiptInput, file: PreparedReceiptFile | null) => Promise<ReceiptActionResult<LocalReceipt>>;
  onDone: () => void;
  onCancel: () => void;
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <span id={id} className="text-sm font-semibold text-red-800">
      {message}
    </span>
  );
}

/** "+ Guardar Comprovante": foto (câmera/galeria) ou PDF, data da entrega, vínculo opcional e observação. */
export function ReceiptForm({ today, appointments, fixedUnitName, onSubmit, onDone, onCancel }: ReceiptFormProps) {
  const online = useOnlineStatus();
  const [file, setFile] = useState<PreparedReceiptFile | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<ReceiptFormField, string>>>({});
  const [message, setMessage] = useState<string | null>(null);
  const options = linkableAppointments(appointments);

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0];
    setFile(null);
    setFileName(selected?.name ?? null);
    setErrors((current) => ({ ...current, file: undefined }));
    if (!selected) return;

    setPreparing(true);
    try {
      const prepared = await prepareReceiptFile(selected);
      if (prepared.ok) setFile(prepared.file);
      else setErrors((current) => ({ ...current, file: prepared.message }));
    } finally {
      setPreparing(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input: CreateReceiptInput = {
      deliveredAt: String(form.get("deliveredAt") ?? ""),
      appointmentId: String(form.get("appointmentId") ?? ""),
      notes: String(form.get("notes") ?? ""),
    };
    setSaving(true);
    setMessage(null);
    try {
      const result = await onSubmit(input, file);
      if (result.ok) {
        onDone();
        return;
      }
      setErrors(result.fieldErrors);
      setMessage(result.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="guardar-titulo" className="flex flex-col gap-4 rounded-xl border-2 border-green-800 bg-white p-4">
      <h2 id="guardar-titulo" className="text-xl font-bold text-neutral-950">
        Guardar comprovante
      </h2>

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <label htmlFor="arquivo-comprovante" className="text-base font-semibold text-neutral-950">
            Foto ou PDF do comprovante
          </label>
          <input
            id="arquivo-comprovante"
            type="file"
            accept={ACCEPT}
            onChange={(event) => void handleFile(event)}
            aria-invalid={errors.file ? true : undefined}
            aria-describedby="erro-arquivo"
            className="min-h-12 w-full rounded-lg border-2 border-dashed border-neutral-700 bg-neutral-50 p-3 text-base text-neutral-950 file:mr-3 file:min-h-10 file:rounded-md file:border-0 file:bg-green-800 file:px-4 file:font-semibold file:text-white"
          />
          {preparing && <span className="text-sm text-neutral-800">Preparando o arquivo…</span>}
          {file && !preparing && (
            <span className="text-sm text-green-900">
              {fileName ? `${fileName} · ` : ""}
              {file.mimeType === "application/pdf" ? "PDF" : "Foto"} pronta ({formatFileSize(file.sizeBytes)}
              {file.compressed ? ", reduzida para economizar dados" : ""})
            </span>
          )}
          <FieldError id="erro-arquivo" message={errors.file} />
        </div>

        <label className="flex flex-col gap-1 text-base font-semibold text-neutral-950">
          Data da entrega
          <input
            name="deliveredAt"
            type="date"
            required
            max={today}
            defaultValue={today}
            aria-invalid={errors.deliveredAt ? true : undefined}
            aria-describedby="erro-data-entrega"
            className={inputClass}
          />
          <FieldError id="erro-data-entrega" message={errors.deliveredAt} />
        </label>

        <label className="flex flex-col gap-1 text-base font-semibold text-neutral-950">
          Agendamento (opcional)
          <select
            name="appointmentId"
            defaultValue=""
            aria-invalid={errors.appointmentId ? true : undefined}
            aria-describedby="erro-agendamento"
            className={inputClass}
          >
            <option value="">Sem vínculo com agendamento</option>
            {options.map((appointment) => (
              <option key={appointment.id} value={appointment.id}>
                {appointmentLabel(appointment, fixedUnitName)}
              </option>
            ))}
          </select>
          <FieldError id="erro-agendamento" message={errors.appointmentId} />
        </label>

        <label className="flex flex-col gap-1 text-base font-semibold text-neutral-950">
          Observação (opcional)
          <textarea name="notes" maxLength={500} rows={2} className={`${inputClass} py-2`} />
          <FieldError id="erro-obs" message={errors.notes} />
        </label>

        {!online && (
          <p role="status" className="rounded-lg border-2 border-amber-600 bg-amber-50 p-3 text-base text-neutral-950">
            Sem internet: para guardar um comprovante novo é preciso conexão. Os já salvos continuam abrindo.
          </p>
        )}
        {message && (
          <p role="alert" className="rounded-lg border-2 border-red-700 bg-red-50 p-3 text-base text-red-900">
            {message}
          </p>
        )}

        <button
          type="submit"
          disabled={saving || preparing || !online || !file}
          className="min-h-12 w-full rounded-full bg-green-800 px-4 text-lg font-semibold text-white hover:bg-green-900 focus:outline-none focus:ring-4 focus:ring-green-800/40 disabled:opacity-60"
        >
          {saving ? "Enviando…" : "Guardar comprovante"}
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
