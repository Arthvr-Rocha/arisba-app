/**
 * Unidade Fixa (central permanente de recebimento da ARISBA).
 *
 * Dados informados pela ARISBA (nov/2026). Campo não confirmado fica `null`:
 * o app mostra "confirme pelo telefone" em vez de inventar endereço ou horário.
 * `openWeekdays` (0 = domingo … 6 = sábado) restringe os dias aceitos no
 * agendamento; `null` = sem restrição de dia.
 */
export interface FixedUnitInfo {
  name: string;
  organization: string;
  municipality: string | null;
  address: string | null;
  /** Texto livre de horário, ex.: "Segunda a sexta, 7h às 16h". */
  openingHours: string | null;
  openWeekdays: readonly number[] | null;
  /** Para exibição, ex.: "(73) 99932-9734". */
  phone: string | null;
  email: string | null;
}

export const FIXED_UNIT: FixedUnitInfo = {
  name: "Unidade de Recebimento de Embalagens Vazias",
  organization: "ARISBA — Associação dos Revendedores de Insumos Agrícolas do Sul da Bahia",
  municipality: "Ilhéus-BA",
  address: "Rodovia Ilhéus/Itabuna, km 22, Bairro Salobrinho — CEP 45663-000",
  openingHours: "Segunda a sexta, das 8h às 17h",
  openWeekdays: [1, 2, 3, 4, 5],
  phone: "(73) 99932-9734",
  email: "ilheuscampolimpo@gmail.com",
};

export function isFixedUnitConfigured(info: FixedUnitInfo = FIXED_UNIT): boolean {
  return info.address !== null && info.openingHours !== null;
}

/** Link `tel:` no formato internacional (+55 + DDD + número), ou null. */
export function phoneHref(phone: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length !== 10 && digits.length !== 11) return null;
  return `tel:+55${digits}`;
}
