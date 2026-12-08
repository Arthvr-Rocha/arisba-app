"use client";

import { useState, type FormEvent } from "react";
import { NfeScanner } from "@/components/nfe-scanner";
import type { CreateNfeRecordInput } from "@/domain/schemas";
import { maskChNFe } from "@/lib/nfe/deadline-view";
import { buildEmissionDate, emissionDayOptions, interpretScannedNfe } from "@/lib/nfe/scanner-helper";
import type { CreateNfeResult, NfeFormField } from "@/lib/offline/sync";

type Step =
  | { kind: "choose" }
  | { kind: "scanner" }
  | { kind: "from_scan"; chNFe: string; year: number; month: string }
  | { kind: "manual" };

interface NewNfeFormProps {
  today: string;
  onSubmit: (input: CreateNfeRecordInput) => Promise<CreateNfeResult>;
  onDone: () => void;
  onCancel: () => void;
}

const inputClass =
  "min-h-12 w-full rounded-lg border-2 border-neutral-700 bg-white px-3 text-lg text-neutral-950 " +
  "focus:border-green-800 focus:outline-none focus:ring-2 focus:ring-green-800/40 aria-[invalid=true]:border-red-700";
const primaryButton =
  "min-h-12 w-full rounded-full bg-green-800 px-4 text-lg font-semibold text-white hover:bg-green-900 " +
  "focus:outline-none focus:ring-4 focus:ring-green-800/40 disabled:opacity-60";
const secondaryButton =
  "min-h-12 w-full rounded-lg border-2 border-neutral-800 px-4 text-lg font-semibold text-neutral-950 " +
  "hover:bg-neutral-100 focus:outline-none focus:ring-4 focus:ring-neutral-800/30";

const MONTH_NAMES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <span id={id} className="text-sm font-semibold text-red-800">
      {message}
    </span>
  );
}

/** Cadastro de NF-e: leitor (QR/código de barras) ou preenchimento manual. */
export function NewNfeForm({ today, onSubmit, onDone, onCancel }: NewNfeFormProps) {
  const [step, setStep] = useState<Step>({ kind: "choose" });
  const [notice, setNotice] = useState<string | null>(null);
  const [errors, setErrors] = useState<Partial<Record<NfeFormField, string>>>({});
  const [formMessage, setFormMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function handleDetected(text: string) {
    const scanned = interpretScannedNfe(text);
    if (!scanned.ok) {
      setNotice(scanned.message);
      setStep({ kind: "choose" });
      return;
    }
    setNotice(null);
    setStep({ kind: "from_scan", chNFe: scanned.chNFe, year: scanned.suggestedYear, month: scanned.suggestedMonth });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const label = String(form.get("label") ?? "");
    let input: CreateNfeRecordInput;

    if (step.kind === "from_scan") {
      const day = Number(form.get("day"));
      const emissionDate = buildEmissionDate(step.year, step.month, day);
      if (!emissionDate) {
        setErrors({ emissionDate: "Escolha o dia da emissão." });
        return;
      }
      input = { emissionDate, label, chNFe: step.chNFe };
    } else {
      input = {
        emissionDate: String(form.get("emissionDate") ?? ""),
        label,
        chNFe: String(form.get("chNFe") ?? ""),
      };
    }

    setSaving(true);
    try {
      const result = await onSubmit(input);
      if (result.ok) {
        onDone();
        return;
      }
      setErrors(result.fieldErrors);
      setFormMessage(result.message);
    } finally {
      setSaving(false);
    }
  }

  if (step.kind === "scanner") {
    return (
      <NfeScanner
        onDetected={handleDetected}
        onClose={() => setStep({ kind: "manual" })}
        onUnavailable={(message) => {
          setNotice(message);
          setStep({ kind: "manual" });
        }}
      />
    );
  }

  return (
    <section
      aria-labelledby="nova-nfe-titulo"
      className="flex flex-col gap-4 rounded-xl border-2 border-green-800 bg-white p-4"
    >
      <h2 id="nova-nfe-titulo" className="text-xl font-bold text-neutral-950">
        Nova Nota Fiscal
      </h2>

      {notice && (
        <p role="status" className="rounded-lg border-2 border-amber-600 bg-amber-50 p-3 text-base text-neutral-950">
          {notice}
        </p>
      )}

      {step.kind === "choose" && (
        <div className="flex flex-col gap-3">
          <button type="button" onClick={() => setStep({ kind: "scanner" })} className={primaryButton}>
            Ler QR Code / Código de Barras
          </button>
          <button type="button" onClick={() => setStep({ kind: "manual" })} className={secondaryButton}>
            Preencher manualmente
          </button>
          <button type="button" onClick={onCancel} className="min-h-12 text-base font-semibold text-neutral-800 underline">
            Cancelar
          </button>
        </div>
      )}

      {(step.kind === "manual" || step.kind === "from_scan") && (
        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          {step.kind === "from_scan" ? (
            <>
              <div className="rounded-lg bg-green-50 p-3 text-base text-neutral-950">
                <p className="font-semibold">Nota lida com sucesso</p>
                <p className="font-mono">{maskChNFe(step.chNFe)}</p>
                <p>
                  Emitida em <strong>{MONTH_NAMES[Number(step.month) - 1]} de {step.year}</strong>.
                </p>
              </div>
              <label className="flex flex-col gap-1 text-base font-semibold text-neutral-950">
                Confirme o dia da emissão (veja na nota)
                <select
                  name="day"
                  required
                  defaultValue=""
                  aria-invalid={errors.emissionDate ? true : undefined}
                  aria-describedby="erro-data"
                  className={inputClass}
                >
                  <option value="" disabled>
                    Escolha o dia
                  </option>
                  {emissionDayOptions(step.year, step.month, today).map((day) => (
                    <option key={day} value={day}>
                      {String(day).padStart(2, "0")}/{step.month}/{step.year}
                    </option>
                  ))}
                </select>
                <FieldError id="erro-data" message={errors.emissionDate ?? errors.chNFe} />
              </label>
            </>
          ) : (
            <>
              <label className="flex flex-col gap-1 text-base font-semibold text-neutral-950">
                Data de emissão da nota
                <input
                  name="emissionDate"
                  type="date"
                  required
                  max={today}
                  aria-invalid={errors.emissionDate ? true : undefined}
                  aria-describedby="erro-data"
                  className={inputClass}
                />
                <FieldError id="erro-data" message={errors.emissionDate} />
              </label>
              <label className="flex flex-col gap-1 text-base font-semibold text-neutral-950">
                Chave de acesso (opcional)
                <input
                  name="chNFe"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="44 números da DANFE"
                  aria-invalid={errors.chNFe ? true : undefined}
                  aria-describedby="erro-chave"
                  className={`${inputClass} font-mono`}
                />
                <FieldError id="erro-chave" message={errors.chNFe} />
              </label>
            </>
          )}

          <label className="flex flex-col gap-1 text-base font-semibold text-neutral-950">
            Apelido (opcional)
            <input
              name="label"
              maxLength={40}
              placeholder="Ex.: Herbicida lote março"
              aria-invalid={errors.label ? true : undefined}
              aria-describedby="erro-apelido"
              className={inputClass}
            />
            <FieldError id="erro-apelido" message={errors.label} />
          </label>

          {formMessage && (
            <p role="alert" className="rounded-lg border-2 border-red-700 bg-red-50 p-3 text-base text-red-900">
              {formMessage}
            </p>
          )}

          <button type="submit" disabled={saving} className={primaryButton}>
            {saving ? "Salvando…" : "Salvar nota"}
          </button>
          <button type="button" onClick={onCancel} className={secondaryButton}>
            Cancelar
          </button>
        </form>
      )}
    </section>
  );
}
