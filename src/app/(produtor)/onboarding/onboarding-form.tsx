"use client";

import { useActionState, useState } from "react";
import { CpfCnpjField } from "@/components/cpf-cnpj-field";
import { MunicipalityPicker } from "@/components/municipality-picker";
import { ARISBA_REGION_MUNICIPALITIES, BAHIA_MUNICIPALITIES, prioritizeMunicipalities } from "@/domain/bahia-municipalities";
import { cpfCnpjKindOf } from "@/domain/cpf-cnpj";
import { saveProducerProfile, type OnboardingField, type OnboardingState, type ProfileFormMode } from "./actions";

/** Os 417 municípios da Bahia, com a região da ARISBA no topo. */
const MUNICIPALITY_OPTIONS = prioritizeMunicipalities(BAHIA_MUNICIPALITIES, ARISBA_REGION_MUNICIPALITIES);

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

/**
 * Município com pesquisa (o `<datalist>` antigo não mostrava a lista na maioria
 * dos celulares). O valor vai para o formulário num campo escondido.
 */
function MunicipalityField({ state }: { state: OnboardingState }) {
  const [value, setValue] = useState(state.values.municipality ?? "");
  const error = state.fieldErrors.municipality;
  const describedBy = error ? "municipality-error" : "municipality-hint";
  return (
    <div className="flex flex-col gap-1">
      <span id="municipality-label" className="text-base font-semibold text-neutral-950">
        Município
      </span>
      <input type="hidden" name="municipality" value={value} />
      <MunicipalityPicker
        id="municipality"
        labelId="municipality-label"
        value={value}
        onChange={setValue}
        invalid={Boolean(error)}
        describedBy={describedBy}
        options={MUNICIPALITY_OPTIONS}
        priorityCount={ARISBA_REGION_MUNICIPALITIES.length}
        priorityLabel="Região da ARISBA"
        restLabel="Outros municípios da Bahia"
      />
      {error ? (
        <span id="municipality-error" className="text-sm font-semibold text-red-800">
          {error}
        </span>
      ) : (
        <span id="municipality-hint" className="text-sm font-normal text-neutral-700">
          Toque e escolha da lista. Para achar mais rápido, digite parte do nome.
        </span>
      )}
    </div>
  );
}

export function OnboardingForm({
  initialValues,
  mode = "onboarding",
}: {
  initialValues: OnboardingState["values"];
  mode?: ProfileFormMode;
}) {
  const [state, formAction, pending] = useActionState(saveProducerProfile, {
    message: null,
    fieldErrors: {},
    values: initialValues,
  });

  return (
    <form action={formAction} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="mode" value={mode} />
      <Field
        field="name"
        label="Nome completo"
        state={state}
        inputProps={{ autoComplete: "name", required: true, maxLength: 120 }}
      />
      <MunicipalityField state={state} />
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
      {mode === "profile" && (
        <CpfCnpjField
          defaultKind={cpfCnpjKindOf(initialValues.cpfCnpj)}
          defaultValue={initialValues.cpfCnpj}
          hint="O mesmo da nota fiscal. Vai no comprovante de devolução e é pedido para agendar. Deixe em branco para apagar."
          error={state.fieldErrors.cpfCnpj}
        />
      )}

      <div aria-live="polite">
        {state.saved && (
          <p role="status" className="rounded-lg border-2 border-green-800 bg-green-50 p-3 text-base text-green-950">
            Dados salvos.
          </p>
        )}
        {state.message && (
          <p role="alert" className="rounded-lg border-2 border-red-700 bg-red-50 p-3 text-base text-red-900">
            {state.message}
          </p>
        )}
      </div>

      <button
        type="submit"
        disabled={pending}
        className="min-h-12 w-full rounded-full bg-green-800 px-4 text-lg font-semibold text-white hover:bg-green-900 focus:outline-none focus:ring-4 focus:ring-green-800/40 disabled:opacity-60"
      >
        {pending ? "Salvando…" : mode === "profile" ? "Salvar alterações" : "Salvar e continuar"}
      </button>
    </form>
  );
}
