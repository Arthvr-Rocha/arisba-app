"use client";

import { useId, useState, type FormEvent } from "react";
import { SignaturePad } from "@/components/signature";
import { formatCpfCnpj } from "@/domain/cpf-cnpj";
import {
  CONTAMINATED_NOTICE,
  GROUP_LABEL,
  GROUP_MATERIALS,
  MATERIAL_LABEL,
  RECEIVING_GROUPS,
  RECEIVING_MESSAGES,
  RECEIVING_VOLUMES,
  deliveredByName,
  describeLine,
  describeTotals,
  groupTotals,
  hasContaminatedWashables,
  isKgLine,
  lineKey,
  parseKgInput,
  parseUnitsInput,
  sortLines,
  volumeLabel,
  type ReceivedLine,
  type ReceivingGroup,
  type ReceivingMaterial,
  type ReceivingVolume,
} from "@/domain/receiving-groups";
import type { AdminService, CheckInDone, CheckInField } from "@/lib/admin/admin-service";
import type { AdminAppointment } from "@/lib/admin/admin-types";
import { destinationOf } from "@/lib/admin/admin-view";
import { formatIsoDateBR } from "@/lib/nfe/deadline-view";
import { AdminDialog, FieldError, Notice, inputClass, labelClass, primaryButton, secondaryButton } from "./admin-ui";

const choiceButton =
  "min-h-12 rounded-lg border-2 px-3 text-base font-semibold focus:outline-none focus:ring-4 focus:ring-green-800/30";
const choiceOn = "border-green-800 bg-green-800 text-white";
const choiceOff = "border-neutral-700 bg-white text-neutral-950 hover:bg-neutral-100";

interface CheckInDialogProps {
  service: AdminService;
  /** Quem está logado: assina "Recebido por". */
  staffName: string;
  appointment: AdminAppointment;
  online: boolean;
  onDone: (done: CheckInDone) => void;
  onClose: () => void;
}

/** Junta a linha nova na lista: mesma combinação soma na linha que já existe. */
export function mergeLine(lines: readonly ReceivedLine[], line: ReceivedLine): ReceivedLine[] {
  const key = lineKey(line);
  const existing = lines.find((item) => lineKey(item) === key);
  if (!existing) return sortLines([...lines, line]);
  return sortLines(
    lines.map((item) => {
      if (lineKey(item) !== key) return item;
      if (isKgLine(item) && isKgLine(line)) return { ...item, kg: Math.round((item.kg + line.kg) * 100) / 100 };
      if (!isKgLine(item) && !isKgLine(line)) return { ...item, quantity: item.quantity + line.quantity } as ReceivedLine;
      return item;
    }),
  );
}

/** Adiciona linhas de um Grupo de Recebimento: material (e volume) por botão, quantidade ou kg digitados. */
export function GroupAdder({
  group,
  lines,
  onAdd,
  onRemove,
}: {
  group: ReceivingGroup;
  /** Linhas já adicionadas neste grupo (aparecem logo abaixo). */
  lines: readonly ReceivedLine[];
  onAdd: (line: ReceivedLine) => void;
  onRemove: (line: ReceivedLine) => void;
}) {
  const materials = GROUP_MATERIALS[group] as readonly ReceivingMaterial[];
  const [material, setMaterial] = useState<ReceivingMaterial>(materials[0] ?? "pead");
  /** Laváveis não contaminadas: volume em litros ou "kg" (coluna Kg do Talão). */
  const [volume, setVolume] = useState<ReceivingVolume | "kg">("1");
  /** Laváveis contaminadas: unidades ou kg. */
  const [measure, setMeasure] = useState<"un" | "kg">("un");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);
  const baseId = useId();
  const byWeight =
    group === "nao_lavavel_contaminada" ||
    (group === "lavavel_nao_contaminada" && volume === "kg") ||
    (group === "lavavel_contaminada" && measure === "kg");

  function add() {
    if (byWeight) {
      const kg = parseKgInput(amount);
      if (Number.isNaN(kg)) return setError(RECEIVING_MESSAGES.kg);
      onAdd({ group, material, kg } as ReceivedLine);
    } else {
      const quantity = parseUnitsInput(amount);
      if (Number.isNaN(quantity)) return setError(RECEIVING_MESSAGES.quantity);
      onAdd(
        group === "lavavel_nao_contaminada"
          ? ({ group, material, volume, quantity } as ReceivedLine)
          : ({ group, material, quantity } as ReceivedLine),
      );
    }
    setAmount("");
    setError(null);
  }

  return (
    <fieldset className="flex flex-col gap-2 rounded-lg border-2 border-neutral-300 p-3">
      <legend className="px-1 text-base font-bold text-neutral-950">{GROUP_LABEL[group]}</legend>
      <div role="group" aria-label="Material" className="flex flex-wrap gap-2">
        {materials.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={material === option}
            onClick={() => setMaterial(option)}
            className={`${choiceButton} ${material === option ? choiceOn : choiceOff}`}
          >
            {MATERIAL_LABEL[option]}
          </button>
        ))}
      </div>
      {group === "lavavel_nao_contaminada" && (
        <div className="flex flex-col gap-1">
          <span id={`${baseId}-volume`} className="text-sm font-semibold text-neutral-900">
            Volume (litros)
          </span>
          <div role="group" aria-labelledby={`${baseId}-volume`} className="grid grid-cols-5 gap-2 sm:grid-cols-10">
            {RECEIVING_VOLUMES.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={volume === option}
                aria-label={volumeLabel(option)}
                onClick={() => setVolume(option)}
                className={`${choiceButton} whitespace-nowrap px-1 tabular-nums ${volume === option ? choiceOn : choiceOff}`}
              >
                {option.replace(".", ",")}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={volume === "kg"}
              aria-label="Em kg"
              onClick={() => setVolume("kg")}
              className={`${choiceButton} whitespace-nowrap px-1 ${volume === "kg" ? choiceOn : choiceOff}`}
            >
              Kg
            </button>
          </div>
        </div>
      )}
      {group === "lavavel_contaminada" && (
        <div role="group" aria-label="Medida" className="grid grid-cols-2 gap-2 sm:max-w-xs">
          {(["un", "kg"] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={measure === option}
              onClick={() => setMeasure(option)}
              className={`${choiceButton} ${measure === option ? choiceOn : choiceOff}`}
            >
              {option === "un" ? "Unidades" : "Kg"}
            </button>
          ))}
        </div>
      )}
      <div className="flex items-end gap-2">
        <label htmlFor={`${baseId}-qtd`} className={`${labelClass} flex-1`}>
          {byWeight ? "Peso (kg)" : "Quantidade (unidades)"}
          <input
            id={`${baseId}-qtd`}
            type="text"
            inputMode={byWeight ? "decimal" : "numeric"}
            autoComplete="off"
            placeholder={byWeight ? "ex.: 2,5" : "ex.: 63"}
            value={amount}
            onChange={(change) => {
              setAmount(change.target.value);
              setError(null);
            }}
            onKeyDown={(key) => {
              if (key.key === "Enter") {
                key.preventDefault();
                add();
              }
            }}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${baseId}-erro` : undefined}
            className={`${inputClass} text-lg`}
          />
        </label>
        <button type="button" onClick={add} className={`${secondaryButton} shrink-0`}>
          + Adicionar
        </button>
      </div>
      <FieldError id={`${baseId}-erro`} message={error ?? undefined} />
      {lines.length > 0 && (
        <ul aria-label={`Adicionado em ${GROUP_LABEL[group]}`} className="flex flex-col gap-2 rounded-lg bg-green-50 p-2">
          {lines.map((line) => (
            <li key={lineKey(line)} className="flex items-center justify-between gap-2">
              <span className="text-base font-semibold text-neutral-950">{describeLine(line)}</span>
              <button
                type="button"
                onClick={() => onRemove(line)}
                className={`${secondaryButton} shrink-0`}
                aria-label={`Remover ${describeLine(line)}`}
              >
                Remover
              </button>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}

/**
 * Check-in no formato do Talão: o Operador adiciona só as linhas que chegaram,
 * informa o Portador quando não é o Produtor e confirma. O servidor emite o
 * Comprovante de Devolução. A previsão do Produtor fica só como referência.
 */
export function CheckInDialog({ service, staffName, appointment, online, onDone, onClose }: CheckInDialogProps) {
  const [lines, setLines] = useState<ReceivedLine[]>([]);
  const [carrierName, setCarrierName] = useState("");
  const [carrierDocument, setCarrierDocument] = useState("");
  const [notes, setNotes] = useState("");
  const [receivedSignature, setReceivedSignature] = useState("");
  const [deliveredSignature, setDeliveredSignature] = useState("");
  const [errors, setErrors] = useState<Partial<Record<CheckInField, string>>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const baseId = useId();

  const totals = groupTotals(lines);
  const producer = appointment.producer;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setMessage(null);
    const result = await service.checkIn(appointment, {
      lines,
      carrierName,
      carrierDocument,
      notes,
      receivedSignature,
      deliveredSignature,
    });
    setSaving(false);
    if (result.ok) {
      onDone(result.data);
      return;
    }
    setErrors(result.fieldErrors);
    setMessage(result.message);
  }

  return (
    <AdminDialog title={`Check-in — ${producer?.name || "Produtor sem nome"}`} onClose={onClose}>
      <div className="flex flex-col gap-1 text-base text-neutral-900">
        <p>
          {destinationOf(appointment).label} · {formatIsoDateBR(appointment.scheduled_date)}
        </p>
        <p>
          {producer?.municipality || "Município não informado"} ·{" "}
          {producer?.cpf_cnpj ? (
            <>
              CPF/CNPJ <strong className="tabular-nums">{formatCpfCnpj(producer.cpf_cnpj)}</strong>
            </>
          ) : (
            "sem CPF/CNPJ no perfil"
          )}
        </p>
        <p className="rounded-lg bg-neutral-100 p-2 text-sm text-neutral-900">
          Previsão do Produtor: laváveis <strong>{appointment.vol_lavaveis}</strong> · não laváveis{" "}
          <strong>{appointment.vol_nao_lavaveis}</strong> · tampas/secundárias <strong>{appointment.vol_tampas_secundarias}</strong>
          {appointment.notes ? ` · Obs.: ${appointment.notes}` : ""}
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <div className="flex flex-col gap-3">
          <p className="text-base font-semibold text-neutral-950">O que chegou (adicione só o que existe na entrega)</p>
          {RECEIVING_GROUPS.map((group) => (
            <GroupAdder
              key={group}
              group={group}
              lines={lines.filter((line) => line.group === group)}
              onAdd={(line) => {
                setLines((current) => mergeLine(current, line));
                setErrors((current) => ({ ...current, lines: undefined }));
              }}
              onRemove={(line) => setLines((current) => current.filter((item) => lineKey(item) !== lineKey(line)))}
            />
          ))}
        </div>

        <section aria-labelledby={`${baseId}-resumo`} className="flex flex-col gap-1 rounded-lg border-2 border-green-800 p-3">
          <h3 id={`${baseId}-resumo`} className="text-base font-bold text-neutral-950">
            Resumo do recebido ({lines.length} {lines.length === 1 ? "linha" : "linhas"})
          </h3>
          {RECEIVING_GROUPS.map((group) => (
            <p key={group} className="text-base text-neutral-950 tabular-nums">
              {GROUP_LABEL[group]}: <strong>{describeTotals(group, totals)}</strong>
            </p>
          ))}
          <FieldError id={`${baseId}-linhas-erro`} message={errors.lines} />
        </section>

        {hasContaminatedWashables(lines) && <Notice tone="info">{CONTAMINATED_NOTICE}</Notice>}

        <details className="rounded-lg border-2 border-neutral-300 p-3" open={errors.carrier ? true : undefined}>
          <summary className="min-h-12 cursor-pointer content-center text-base font-semibold text-neutral-950">
            Quem entregou não é o Produtor? (Portador)
          </summary>
          <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label htmlFor={`${baseId}-portador`} className={labelClass}>
              Nome de quem entregou
              <input
                id={`${baseId}-portador`}
                value={carrierName}
                maxLength={120}
                autoComplete="off"
                onChange={(change) => {
                  setCarrierName(change.target.value);
                  setErrors((current) => ({ ...current, carrier: undefined }));
                }}
                aria-invalid={errors.carrier ? true : undefined}
                className={inputClass}
              />
            </label>
            <label htmlFor={`${baseId}-portador-doc`} className={labelClass}>
              CPF ou RG de quem entregou
              <input
                id={`${baseId}-portador-doc`}
                value={carrierDocument}
                maxLength={30}
                autoComplete="off"
                onChange={(change) => {
                  setCarrierDocument(change.target.value);
                  setErrors((current) => ({ ...current, carrier: undefined }));
                }}
                aria-invalid={errors.carrier ? true : undefined}
                className={inputClass}
              />
            </label>
          </div>
          <FieldError id={`${baseId}-portador-erro`} message={errors.carrier} />
        </details>

        <label htmlFor={`${baseId}-notes`} className={labelClass}>
          <span>
            Observações <span className="font-normal text-neutral-800">(opcional, vão no Comprovante)</span>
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

        <fieldset className="flex flex-col gap-4 rounded-lg border-2 border-neutral-300 p-2 sm:p-3">
          <legend className="px-1 text-base font-bold text-neutral-950">Assinaturas (como no Talão)</legend>
          <SignaturePad
            label={`Devolvido por — ${deliveredByName(carrierName, producer?.name)}`}
            onChange={(path) => {
              setDeliveredSignature(path);
              setErrors((current) => ({ ...current, deliveredSignature: undefined }));
            }}
            error={errors.deliveredSignature}
          />
          <SignaturePad
            label={`Recebido por — ${staffName}`}
            onChange={(path) => {
              setReceivedSignature(path);
              setErrors((current) => ({ ...current, receivedSignature: undefined }));
            }}
            error={errors.receivedSignature}
          />
        </fieldset>

        {message && !Object.values(errors).includes(message) && !errors.receivedSignature && !errors.deliveredSignature && (
          <Notice tone="error">{message}</Notice>
        )}
        {!online && <Notice tone="info">Sem internet: o Check-in precisa de conexão para emitir o Comprovante.</Notice>}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className={secondaryButton}>
            Voltar
          </button>
          <button type="submit" disabled={saving || !online || lines.length === 0} className={primaryButton}>
            {saving ? "Emitindo…" : "Confirmar Check-in e emitir Comprovante"}
          </button>
        </div>
      </form>
    </AdminDialog>
  );
}
