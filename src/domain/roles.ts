import type { StaffRole, UserRole } from "./types";

/**
 * Papéis da ARISBA (ADR 0002). Espelha as funções do banco:
 * `is_arisba_staff()` (Gestor ou Operador) e `is_arisba_admin()` (só Gestor).
 * A regra de verdade está no RLS; aqui só decide rota e o que a tela mostra.
 */

/** Gestor ou Operador ARISBA (entra no `/admin`). */
export function isArisbaStaff(role: UserRole | null | undefined): role is StaffRole {
  return role === "arisba_admin" || role === "arisba_operator";
}

/** Ações do `/admin` que dependem do papel. */
export interface StaffPermissions {
  /** Criar, editar, desativar e reativar RIs. */
  manageEvents: boolean;
  /** Exportar a planilha (.xlsx) de Agendamentos (traz telefone dos Produtores). Trava só de interface (decisão de 27/11/2026). */
  exportSpreadsheet: boolean;
  /** Cancelar Agendamento (só a gerente; travado também no trigger do banco). */
  cancelAppointments: boolean;
}

/** Gestor faz tudo; Operador só consulta Agendamentos e faz/desfaz Check-in. */
export function staffPermissions(role: StaffRole): StaffPermissions {
  const manager = role === "arisba_admin";
  return { manageEvents: manager, exportSpreadsheet: manager, cancelAppointments: manager };
}

/** Nome do papel na interface (glossário: nunca "Admin"). */
export const STAFF_ROLE_LABEL: Record<StaffRole, string> = {
  arisba_admin: "Gestor ARISBA",
  arisba_operator: "Operador ARISBA",
};
