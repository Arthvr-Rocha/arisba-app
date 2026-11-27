import { todayInBahia } from "@/domain/deadlines";
import { describeReceiptRetention, type ReceiptRetention } from "@/domain/receipts";
import {
  GROUP_LABEL,
  RECEIVING_GROUPS,
  describeLine,
  describeTotals,
  groupTotals,
  hasContaminatedWashables,
  sortLines,
  type ReceivingGroup,
} from "@/domain/receiving-groups";
import { OFFICIAL_TIME_ZONE, type IsoDateString } from "@/domain/types";
import type { LocalReturnReceipt } from "@/lib/offline/db";

const BAHIA_DATE_TIME = new Intl.DateTimeFormat("pt-BR", {
  timeZone: OFFICIAL_TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Instante ISO → `10/12/2026 10:45` (horário da Bahia). Inválido → `""`. */
export function formatBahiaInstant(timestamp: string | null | undefined): string {
  if (!timestamp) return "";
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "";
  const parts = BAHIA_DATE_TIME.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("day")}/${get("month")}/${get("year")} ${get("hour")}:${get("minute")}`;
}

/** Regras de exibição do Comprovante de Devolução (puras, sem React). */

/** Data da entrega (dia civil na Bahia) a partir do instante de emissão. */
export function issuedDate(receipt: Pick<LocalReturnReceipt, "issued_at">): IsoDateString {
  return todayInBahia(new Date(receipt.issued_at));
}

/** `10/12/2026 10:45` (horário da Bahia). */
export function issuedDateTime(receipt: Pick<LocalReturnReceipt, "issued_at">): string {
  return formatBahiaInstant(receipt.issued_at);
}

/** Guarda mínima de 1 ano contada da entrega (igual aos Comprovantes Anexados). */
export function returnReceiptRetention(receipt: Pick<LocalReturnReceipt, "issued_at">, today: IsoDateString): ReceiptRetention {
  return describeReceiptRetention(issuedDate(receipt), today);
}

/** `Unidade de Recebimento… — Ilhéus-BA` / `Parque de Exposições — Itabuna`. */
export function receiptLocation(receipt: Pick<LocalReturnReceipt, "location_name" | "location_municipality">): string {
  return `${receipt.location_name} — ${receipt.location_municipality}`;
}

export interface ReceiptGroupSection {
  group: ReceivingGroup;
  label: string;
  lines: string[];
  total: string;
}

/** Linhas agrupadas por Grupo de Recebimento, na ordem do Talão (grupos vazios ficam de fora). */
export function receiptSections(receipt: Pick<LocalReturnReceipt, "items">): ReceiptGroupSection[] {
  const lines = sortLines(receipt.items);
  const totals = groupTotals(lines);
  return RECEIVING_GROUPS.flatMap((group) => {
    const groupLines = lines.filter((line) => line.group === group);
    if (groupLines.length === 0) return [];
    return [{ group, label: GROUP_LABEL[group], lines: groupLines.map(describeLine), total: describeTotals(group, totals) }];
  });
}

export function showsContaminatedNotice(receipt: Pick<LocalReturnReceipt, "items">): boolean {
  return hasContaminatedWashables(receipt.items);
}

/** Aviso do Comprovante cancelado: por quem e quando (o que se souber). */
export function cancellationText(
  receipt: Pick<LocalReturnReceipt, "cancelled_by_name" | "cancelled_at">,
): string {
  const by = receipt.cancelled_by_name ? ` por ${receipt.cancelled_by_name}` : "";
  const at = formatBahiaInstant(receipt.cancelled_at);
  return (
    `A ARISBA cancelou este comprovante${by}${at ? ` em ${at}` : ""}. ` +
    "Ele não vale como prova de devolução; se houve nova entrega, o comprovante novo aparece aqui."
  );
}

/** Título da janela ao imprimir: vira o nome sugerido do PDF. */
export function receiptPrintTitle(receipt: Pick<LocalReturnReceipt, "receipt_number">): string {
  return `Comprovante de Devolução ${receipt.receipt_number}`;
}

/** Item da Carteira: Comprovante de Devolução (emitido) ou Anexado (enviado pelo Produtor), por data. */
export type WalletEntry<A> =
  | { kind: "issued"; date: IsoDateString; sortKey: string; receipt: LocalReturnReceipt }
  | { kind: "attached"; date: IsoDateString; sortKey: string; receipt: A };

/** Junta os dois tipos numa lista só, do mais recente ao mais antigo. */
export function walletEntries<A extends { delivered_at: string; created_at: string }>(
  issued: readonly LocalReturnReceipt[],
  attached: readonly A[],
): WalletEntry<A>[] {
  const entries: WalletEntry<A>[] = [
    ...issued.map((receipt) => ({ kind: "issued" as const, date: issuedDate(receipt), sortKey: receipt.issued_at, receipt })),
    ...attached.map((receipt) => ({
      kind: "attached" as const,
      date: receipt.delivered_at,
      sortKey: `${receipt.delivered_at}T99${receipt.created_at}`,
      receipt,
    })),
  ];
  return entries.sort((a, b) => b.date.localeCompare(a.date) || b.sortKey.localeCompare(a.sortKey));
}
