"use client";

import { useActionState } from "react";
import { saveProducerProfile, type OnboardingField, type OnboardingState } from "./actions";
import { SOUTH_BAHIA_MUNICIPALITIES } from "./municipalities";

const inputClass =
  "min-h-12 w-full rounded-lg border-2 border-neutral-700 bg-white px-3 text-lg text-neutral-950 " +
  "focus:border-green-800 focus:outline-none focus:ring-2 focus:ring-green-800/40 aria-[invalid=true]:border-red-700";

interface FieldProps {
  field: OnboardingField;
  label: string;
  hint?: string;
  state: OnboardingState;
  inputProps: React.InputHTMLAttributes<HTMLInputElement>;
}

function Field({ field, label, hint, state, inputProps }: FieldProps) {
  const error = state.fieldErrors[field];
  const describedBy = error ? `${field}-error` : hint ? `${field}-hint` : undefined;
  return (
    <label className="flex flex-col gap-1 text-base font-semibold text-neutral-950">
      {label}
      <input
        name={field}
        defaultValue={state.values[field]}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={inputClass}
        {...inputProps}
      />
      {hint && !error && (
        <span id={`${field}-hint`} className="text-sm font-normal text-neutral-700">
          {hint}
        </span>
      )}
      {error && (
        <span id={`${field}-error`} className="text-sm font-semibold text-red-800">
          {error}
        </span>
      )}
    </label>
  );
}

export function OnboardingForm({ initialValues }: { initialValues: OnboardingState["values"] }) {
  const [state, formAction, pending] = useActionState(saveProducerProfile, {
    message: null,
    fieldErrors: {},
    values: initialValues,
  });

  return (
    <form action={formAction} noValidate className="flex flex-col gap-4">
      <Field
        field="name"
        label="Nome completo"
        state={state}
        inputProps={{ autoComplete: "name", required: true, maxLength: 120 }}
      />
      <Field
        field="municipality"
        label="Município"
        hint="Comece a digitar e escolha da lista, ou escreva o nome."
        state={state}
        inputProps={{ list: "municipios-sul-bahia", autoComplete: "address-level2", required: true, maxLength: 80 }}
      />
      <datalist id="municipios-sul-bahia">
        {SOUTH_BAHIA_MUNICIPALITIES.map((municipality) => (
          <option key={municipality} value={municipality} />
        ))}
      </datalist>
      <Field
        field="propertyName"
        label="Nome da propriedade / fazenda (opcional)"
        state={state}
        inputProps={{ maxLength: 120 }}
      />
      <Field
        field="phone"
        label="Telefone / WhatsApp (opcional)"
        hint="Com DDD. Ex.: (73) 99999-9999"
        state={state}
        inputProps={{ type: "tel", inputMode: "tel", autoComplete: "tel" }}
      />

      <div aria-live="polite">
        {state.message && (
          <p role="alert" className="rounded-lg border-2 border-red-700 bg-red-50 p-3 text-base text-red-900">
            {state.message}
          </p>
        )}
      </div>

      <button
        type="submit"
        disabled={pending}
        className="min-h-12 w-full rounded-lg bg-green-800 px-4 text-lg font-semibold text-white hover:bg-green-900 focus:outline-none focus:ring-4 focus:ring-green-800/40 disabled:opacity-60"
      >
        {pending ? "Salvando…" : "Salvar e continuar"}
      </button>
    </form>
  );
}
