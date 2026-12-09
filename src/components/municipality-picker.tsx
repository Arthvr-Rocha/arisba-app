"use client";

import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { BAHIA_MUNICIPALITIES } from "@/domain/bahia-municipalities";
import { findMunicipality, searchMunicipalities } from "@/lib/admin/admin-view";

interface MunicipalityPickerProps {
  id: string;
  /** Id do rótulo visível: o leitor de tela anuncia "Município, Itabuna" (rótulo + valor). */
  labelId?: string;
  value: string;
  onChange: (municipality: string) => void;
  invalid?: boolean;
  describedBy?: string;
  options?: readonly string[];
  /**
   * Quantos dos primeiros `options` formam o grupo em destaque (ex.: região da
   * ARISBA). Com a pesquisa vazia, a lista mostra os títulos dos dois grupos.
   */
  priorityCount?: number;
  priorityLabel?: string;
  restLabel?: string;
}

/**
 * Seletor de município com pesquisa (combobox ARIA): lista os 417 municípios
 * da Bahia e filtra enquanto digita, sem ligar para acento ou maiúscula.
 * O painel abre logo abaixo do campo (não flutua), então funciona dentro do
 * `<dialog>` e em tela de celular.
 */
export function MunicipalityPicker({
  id,
  labelId,
  value,
  onChange,
  invalid,
  describedBy,
  options = BAHIA_MUNICIPALITIES,
  priorityCount = 0,
  priorityLabel = "Mais próximos",
  restLabel = "Outros municípios",
}: MunicipalityPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const baseId = useId();
  const listId = `${baseId}-lista`;
  const optionId = (index: number) => `${baseId}-opcao-${index}`;

  const results = useMemo(() => searchMunicipalities(options, query), [options, query]);
  const showGroups = priorityCount > 0 && query.trim() === "";
  const selected = findMunicipality(options, value);

  function openPanel() {
    setQuery("");
    const index = selected ? options.indexOf(selected) : 0;
    setActive(Math.max(0, index));
    setOpen(true);
    // Rola até o selecionado depois que a lista aparecer.
    requestAnimationFrame(() => document.getElementById(optionId(Math.max(0, index)))?.scrollIntoView({ block: "center" }));
  }

  function close(focusTrigger: boolean) {
    setOpen(false);
    if (focusTrigger) triggerRef.current?.focus();
  }

  function choose(municipality: string) {
    onChange(municipality);
    close(true);
  }

  function moveTo(index: number) {
    if (results.length === 0) return;
    const next = Math.min(results.length - 1, Math.max(0, index));
    setActive(next);
    document.getElementById(optionId(next))?.scrollIntoView({ block: "nearest" });
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        moveTo(active + 1);
        break;
      case "ArrowUp":
        event.preventDefault();
        moveTo(active - 1);
        break;
      case "PageDown":
        event.preventDefault();
        moveTo(active + 8);
        break;
      case "PageUp":
        event.preventDefault();
        moveTo(active - 8);
        break;
      case "Enter": {
        // Não envia o formulário: Enter escolhe o município em destaque.
        event.preventDefault();
        const municipality = results[active];
        if (municipality) choose(municipality);
        break;
      }
      case "Escape":
        // Fecha só a lista, não a janela do RI.
        event.preventDefault();
        event.stopPropagation();
        close(true);
        break;
    }
  }

  return (
    <div
      className="flex flex-col gap-2"
      onBlur={(event) => {
        if (open && !event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-labelledby={labelId ? `${labelId} ${id}` : undefined}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        data-invalid={invalid ? "true" : undefined}
        aria-describedby={describedBy}
        onClick={() => (open ? close(false) : openPanel())}
        className="flex min-h-12 w-full items-center justify-between gap-2 rounded-lg border-2 border-neutral-700 bg-white px-3 text-left text-base text-neutral-950 focus:border-green-800 focus:outline-none focus:ring-2 focus:ring-green-800/40 data-[invalid=true]:border-red-700"
      >
        <span className={value ? "font-normal" : "text-neutral-700"}>{value || "Escolha o município"}</span>
        <svg viewBox="0 0 24 24" aria-hidden="true" className={`h-5 w-5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}>
          <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && (
        <div className="flex flex-col gap-2 rounded-lg border-2 border-green-800 bg-white p-2 shadow-lg">
          <input
            type="search"
            role="combobox"
            aria-label="Pesquisar município"
            aria-autocomplete="list"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={results.length > 0 ? optionId(active) : undefined}
            autoFocus
            autoComplete="off"
            enterKeyHint="done"
            placeholder="Pesquisar (ex.: ilheus)"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
              listRef.current?.scrollTo({ top: 0 });
            }}
            onKeyDown={handleKeyDown}
            className="min-h-12 w-full rounded-lg border-2 border-neutral-700 bg-white px-3 text-base text-neutral-950 focus:border-green-800 focus:outline-none focus:ring-2 focus:ring-green-800/40"
          />
          <p aria-live="polite" className="px-1 text-sm text-neutral-800">
            {query.trim()
              ? `${results.length} ${results.length === 1 ? "município encontrado" : "municípios encontrados"}`
              : `${options.length} municípios da Bahia`}
          </p>
          <ul ref={listRef} id={listId} role="listbox" aria-label="Municípios da Bahia" className="max-h-64 overflow-y-auto overscroll-contain">
            {results.length === 0 && <li className="px-3 py-3 text-base text-neutral-800">Nenhum município encontrado.</li>}
            {results.map((municipality, index) => {
              const isSelected = municipality === selected;
              const isActive = index === active;
              const groupTitle =
                showGroups && index === 0 ? priorityLabel : showGroups && index === priorityCount ? restLabel : null;
              return [
                groupTitle && (
                  <li
                    key={`grupo-${index}`}
                    aria-hidden="true"
                    className="px-3 pb-1 pt-3 text-sm font-bold uppercase tracking-wide text-green-800 first:pt-1"
                  >
                    {groupTitle}
                  </li>
                ),
                <li
                  key={municipality}
                  id={optionId(index)}
                  role="option"
                  aria-selected={isSelected}
                  // mousedown + preventDefault: o campo de pesquisa não perde o foco antes do clique.
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseMove={() => setActive(index)}
                  onClick={() => choose(municipality)}
                  className={`flex min-h-12 cursor-pointer items-center justify-between rounded-md px-3 text-base ${
                    isActive ? "bg-green-100 text-green-950" : "text-neutral-950"
                  } ${isSelected ? "font-bold" : ""}`}
                >
                  {municipality}
                  {isSelected && <span aria-hidden="true">✓</span>}
                </li>,
              ];
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
