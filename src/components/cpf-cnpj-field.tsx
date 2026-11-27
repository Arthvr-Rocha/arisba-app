"use client";

import { useId, useState } from "react";
import {
  CPF_CNPJ_MASKED_LENGTH,
  CPF_CNPJ_PLACEHOLDER,
  maskCpfCnpjInput,
  type CpfCnpjKind,
} from "@/domain/cpf-cnpj";

const OPTIONS: { kind: CpfCnpjKind; label: string; detail: string }[] = [
  { kind: "cpf", label: "CPF", detail: "Pessoa física" },
  { kind: "cnpj", label: "CNPJ", detail: "Empresa" },
];

const inputClass =
  "min-h-12 w-full rounded-lg border-2 border-neutral-700 bg-white px-3 text-lg text-neutral-950 " +
  "focus:border-green-800 focus:outline-none focus:ring-2 focus:ring-green-800/40 aria-[invalid=true]:border-red-700";

interface CpfCnpjFieldProps {
  /** Opção marcada ao abrir (a do documento salvo, ou CPF). */
  defaultKind: CpfCnpjKind;
  /** Número salvo (com ou sem máscara). */
  defaultValue?: string;
  hint: string;
  error?: string;
  legend?: string;
}

/**
 * Escolha CPF ou CNPJ e digite o número com a máscara daquele documento.
 * Envia no formulário `cpfCnpjKind` ("cpf" | "cnpj") e `cpfCnpj` (mascarado).
 */
export function CpfCnpjField({ defaultKind, defaultValue = "", hint, error, legend = "CPF ou CNPJ" }: CpfCnpjFieldProps) {
  const id = useId();
  const [kind, setKind] = useState<CpfCnpjKind>(defaultKind);
  const [value, setValue] = useState(() => maskCpfCnpjInput(defaultValue, defaultKind));
  const hintId = `${id}-ajuda`;
  const errorId = `${id}-erro`;

  function choose(next: CpfCnpjKind) {
    setKind(next);
    setValue((current) => maskCpfCnpjInput(current, next));
  }

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="pb-1 text-base font-semibold text-neutral-950">{legend}</legend>
      <span id={hintId} className="text-sm text-neutral-800">
        {hint}
      </span>
      <div className="grid grid-cols-2 gap-2">
        {OPTIONS.map((option) => (
          <label
            key={option.kind}
            className={`flex min-h-12 cursor-pointer flex-col items-center justify-center rounded-lg border-2 px-3 py-1 text-center focus-within:ring-4 focus-within:ring-green-800/30 ${
              kind === option.kind
                ? "border-green-800 bg-green-800 text-white"
                : "border-neutral-700 bg-white text-neutral-950 hover:bg-neutral-100"
            }`}
          >
            <input
              type="radio"
              name="cpfCnpjKind"
              value={option.kind}
              checked={kind === option.kind}
              onChange={() => choose(option.kind)}
              className="sr-only"
            />
            <span className="text-lg font-bold">{option.label}</span>
            <span className="text-sm">{option.detail}</span>
          </label>
        ))}
      </div>
      <label htmlFor={`${id}-numero`} className="text-base font-semibold text-neutral-950">
        Número do {kind === "cpf" ? "CPF" : "CNPJ"}
      </label>
      <input
        id={`${id}-numero`}
        name="cpfCnpj"
        inputMode="numeric"
        autoComplete="off"
        value={value}
        onChange={(event) => setValue(maskCpfCnpjInput(event.target.value, kind))}
        maxLength={CPF_CNPJ_MASKED_LENGTH[kind]}
        placeholder={CPF_CNPJ_PLACEHOLDER[kind]}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${hintId} ${errorId}` : hintId}
        className={inputClass}
      />
      {error && (
        <p id={errorId} role="alert" className="text-sm font-semibold text-red-800">
          {error}
        </p>
      )}
    </fieldset>
  );
}
