/**
 * Perfis de acesso do app (ADR 0002):
 * - `producer`: Produtor;
 * - `arisba_admin`: Gestor ARISBA (tudo do Operador + RIs, cancelamento e planilha);
 * - `arisba_operator`: Operador ARISBA (Agendamentos e Check-in).
 */
export type UserRole = "producer" | "arisba_admin" | "arisba_operator";

/** Papéis da equipe ARISBA (acessam o `/admin`). */
export type StaffRole = Exclude<UserRole, "producer">;

/** Semáforo de urgência do prazo de devolução. */
export type UrgencyStatus = "verde" | "amarelo" | "vermelho" | "vencido";

/** Marcos de alerta (dias antes do vencimento), do menos para o mais urgente. */
export const ALERT_MILESTONES = [90, 60, 30, 7] as const;
export type AlertMilestone = (typeof ALERT_MILESTONES)[number];

/** Categorias de embalagem no agendamento. */
export type PackagingCategory = "lavaveis" | "nao_lavaveis" | "tampas_secundarias";

/** Quantidade de embalagens por categoria. */
export type PackagingVolumes = Record<PackagingCategory, number>;

/**
 * Data civil `YYYY-MM-DD`, sem hora nem fuso.
 * Datas de negócio (emissão, vencimento, evento) sempre trafegam neste formato
 * para evitar deslocamentos de meia-noite entre UTC e America/Bahia.
 */
export type IsoDateString = string;

/** Fuso oficial para todos os cálculos de data. */
export const OFFICIAL_TIME_ZONE = "America/Bahia";

/** Prazo legal de devolução (Lei nº 14.785/2023), em dias corridos. */
export const RETURN_DEADLINE_DAYS = 365;
