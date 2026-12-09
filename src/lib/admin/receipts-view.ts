import { RECEIVING_GROUPS, groupTotals, type GroupTotals } from "@/domain/receiving-groups";
import type { AdminAppointment, AdminReceipt } from "./admin-types";
import { municipalityKey } from "./admin-view";

/** Aba "Comprovantes" do /admin: lista, pesquisa, filtros e total de peso recebido. */

export interface ReceiptTotals {
  /** Comprovantes válidos somados. */
  count: number;
  /** Peso recebido: soma das linhas registradas em kg (2 casas). */
  kg: number;
  /** Unidades registradas sem peso (não entram no kg). */
  unitsWithoutWeight: number;
  byGroup: GroupTotals;
}

/** Total dos Comprovantes **válidos** (cancelados não contam). */
export function receiptTotals(receipts: readonly AdminReceipt[]): ReceiptTotals {
  const valid = receipts.filter((receipt) => receipt.status === "valid");
  const byGroup = groupTotals(valid.flatMap((receipt) => receipt.items));
  let kgCents = 0;
  let units = 0;
  for (const group of RECEIVING_GROUPS) {
    kgCents += Math.round(byGroup[group].kg * 100);
    units += byGroup[group].units;
  }
  return { count: valid.length, kg: kgCents / 100, unitsWithoutWeight: units, byGroup };
}

/** `0,122 t` — kg em toneladas, 3 casas. */
export function formatTonnes(kg: number): string {
  return `${(kg / 1000).toFixed(3).replace(".", ",")} t`;
}

export interface ReceiptListFilters {
  /** Nº do Comprovante (inteiro ou só o final), produtor, CPF/CNPJ, local ou município. */
  query: string;
  status: AdminReceipt["status"] | "all";
  destination: "all" | "fixed_unit" | "events";
  /** `null` = todos. Compara com o município do local **ou** do produtor. */
  municipality: string | null;
  /** Data da entrega de / até (inclusive), `YYYY-MM-DD` ou `null`. */
  from: string | null;
  to: string | null;
}

/** Padrão: só os válidos (são os que contam no total). */
export const EMPTY_RECEIPT_FILTERS: ReceiptListFilters = {
  query: "",
  status: "valid",
  destination: "all",
  municipality: null,
  from: null,
  to: null,
};

/** Todos os Comprovantes dos Agendamentos, do emitido mais recente ao mais antigo. */
export function listReceipts(appointments: readonly Pick<AdminAppointment, "receipts">[]): AdminReceipt[] {
  return appointments
    .flatMap((appointment) => appointment.receipts)
    .sort((a, b) => b.issued_at.localeCompare(a.issued_at));
}

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
const alnum = (text: string) => fold(text).replace(/[^0-9a-z]/g, "");

function matchesQuery(receipt: AdminReceipt, query: string): boolean {
  const trimmed = query.trim();
  if (trimmed === "") return true;
  // Só números e pontuação: número curto = final do Comprovante; longo = número inteiro ou CPF/CNPJ.
  if (/^[\d.\-/\s]+$/.test(trimmed)) {
    const digits = trimmed.replace(/\D/g, "");
    if (digits.length <= 7) return Number(receipt.receipt_number.split("-").pop()) === Number(digits);
    return alnum(receipt.receipt_number).includes(digits) || (receipt.producer_cpf_cnpj ?? "").includes(digits);
  }
  const q = fold(trimmed);
  if (alnum(receipt.receipt_number).includes(alnum(trimmed))) return true;
  return [receipt.producer_name, receipt.location_name, receipt.location_municipality, receipt.producer_municipality].some(
    (field) => fold(field).includes(q),
  );
}

export function filterReceipts(receipts: readonly AdminReceipt[], filters: ReceiptListFilters): AdminReceipt[] {
  const municipality = filters.municipality === null ? null : municipalityKey(filters.municipality);
  return receipts.filter(
    (receipt) =>
      (filters.status === "all" || receipt.status === filters.status) &&
      (filters.destination === "all" ||
        (filters.destination === "fixed_unit" ? receipt.destination_type === "fixed_unit" : receipt.destination_type === "receiving_event")) &&
      (municipality === null ||
        municipalityKey(receipt.location_municipality) === municipality ||
        municipalityKey(receipt.producer_municipality) === municipality) &&
      (filters.from === null || receipt.scheduled_date >= filters.from) &&
      (filters.to === null || receipt.scheduled_date <= filters.to) &&
      matchesQuery(receipt, filters.query),
  );
}
