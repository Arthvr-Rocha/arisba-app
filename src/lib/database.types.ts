/**
 * Tipos do banco Supabase (schema `public`), no formato de `supabase gen types typescript`.
 * Mantidos à mão até o D04; devem refletir fielmente supabase/migrations/*.sql.
 * Datas `date` e `time` chegam como string (`YYYY-MM-DD` / `HH:MM:SS`).
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          role: Database["public"]["Enums"]["user_role"];
          name: string;
          municipality: string;
          property_name: string | null;
          phone: string | null;
          /** Fase 2 · ticket 02: só dígitos, 11 (CPF) ou 14 (CNPJ). */
          cpf_cnpj: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          role?: Database["public"]["Enums"]["user_role"];
          name?: string;
          municipality?: string;
          property_name?: string | null;
          phone?: string | null;
          cpf_cnpj?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          role?: Database["public"]["Enums"]["user_role"];
          name?: string;
          municipality?: string;
          property_name?: string | null;
          phone?: string | null;
          cpf_cnpj?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      nfe_records: {
        Row: {
          id: string;
          user_id: string;
          emission_date: string;
          due_date: string;
          label: string | null;
          ch_nfe: string | null;
          photo_path: string | null;
          status: Database["public"]["Enums"]["nfe_status"];
          returned_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          emission_date: string;
          due_date?: never;
          label?: string | null;
          ch_nfe?: string | null;
          photo_path?: string | null;
          status?: Database["public"]["Enums"]["nfe_status"];
          returned_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          emission_date?: string;
          due_date?: never;
          label?: string | null;
          ch_nfe?: string | null;
          photo_path?: string | null;
          status?: Database["public"]["Enums"]["nfe_status"];
          returned_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "nfe_records_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      nfe_alert_logs: {
        Row: {
          id: string;
          nfe_record_id: string;
          milestone: number;
          sent_at: string;
        };
        Insert: {
          id?: string;
          nfe_record_id: string;
          milestone: number;
          sent_at?: string;
        };
        Update: {
          id?: string;
          nfe_record_id?: string;
          milestone?: number;
          sent_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "nfe_alert_logs_nfe_record_id_fkey";
            columns: ["nfe_record_id"];
            isOneToOne: false;
            referencedRelation: "nfe_records";
            referencedColumns: ["id"];
          },
        ];
      };
      receiving_events: {
        Row: {
          id: string;
          municipality: string;
          location_name: string;
          address: string;
          event_date: string;
          start_time: string;
          end_time: string;
          notes: string | null;
          is_active: boolean;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          municipality: string;
          location_name: string;
          address: string;
          event_date: string;
          start_time: string;
          end_time: string;
          notes?: string | null;
          is_active?: boolean;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          municipality?: string;
          location_name?: string;
          address?: string;
          event_date?: string;
          start_time?: string;
          end_time?: string;
          notes?: string | null;
          is_active?: boolean;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "receiving_events_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      appointments: {
        Row: {
          id: string;
          user_id: string;
          destination_type: Database["public"]["Enums"]["appointment_destination"];
          receiving_event_id: string | null;
          scheduled_date: string;
          vol_lavaveis: number;
          vol_nao_lavaveis: number;
          vol_tampas_secundarias: number;
          status: Database["public"]["Enums"]["appointment_status"];
          checked_in_at: string | null;
          checked_in_by: string | null;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          destination_type: Database["public"]["Enums"]["appointment_destination"];
          receiving_event_id?: string | null;
          scheduled_date: string;
          vol_lavaveis?: number;
          vol_nao_lavaveis?: number;
          vol_tampas_secundarias?: number;
          status?: Database["public"]["Enums"]["appointment_status"];
          checked_in_at?: string | null;
          checked_in_by?: string | null;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          destination_type?: Database["public"]["Enums"]["appointment_destination"];
          receiving_event_id?: string | null;
          scheduled_date?: string;
          vol_lavaveis?: number;
          vol_nao_lavaveis?: number;
          vol_tampas_secundarias?: number;
          status?: Database["public"]["Enums"]["appointment_status"];
          checked_in_at?: string | null;
          checked_in_by?: string | null;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "appointments_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "appointments_receiving_event_id_fkey";
            columns: ["receiving_event_id"];
            isOneToOne: false;
            referencedRelation: "receiving_events";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "appointments_checked_in_by_fkey";
            columns: ["checked_in_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      receipts: {
        Row: {
          id: string;
          user_id: string;
          appointment_id: string | null;
          delivered_at: string;
          storage_path: string;
          mime_type: string;
          file_size_bytes: number;
          notes: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          appointment_id?: string | null;
          delivered_at: string;
          storage_path: string;
          mime_type: string;
          file_size_bytes: number;
          notes?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          appointment_id?: string | null;
          delivered_at?: string;
          storage_path?: string;
          mime_type?: string;
          file_size_bytes?: number;
          notes?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "receipts_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "receipts_appointment_id_fkey";
            columns: ["appointment_id"];
            isOneToOne: false;
            referencedRelation: "appointments";
            referencedColumns: ["id"];
          },
        ];
      };
      /** Fase 2 · tickets 03/04: Comprovante de Devolução (só leitura pela API; escrita pelas RPCs). */
      return_receipts: {
        Row: {
          id: string;
          appointment_id: string;
          user_id: string;
          receipt_year: number;
          receipt_seq: number;
          receipt_number: string;
          verification_code: string;
          status: Database["public"]["Enums"]["return_receipt_status"];
          issued_at: string;
          issued_by: string | null;
          issued_by_name: string;
          producer_name: string;
          producer_municipality: string;
          producer_cpf_cnpj: string | null;
          destination_type: Database["public"]["Enums"]["appointment_destination"];
          location_name: string;
          location_municipality: string;
          location_address: string | null;
          scheduled_date: string;
          items: Json;
          carrier_name: string | null;
          carrier_document: string | null;
          notes: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          cancelled_by_name: string | null;
          received_signature: string | null;
          delivered_signature: string | null;
        };
        Insert: {
          id?: string;
          appointment_id: string;
          user_id: string;
          receipt_year: number;
          receipt_seq: number;
          receipt_number: string;
          verification_code: string;
          status?: Database["public"]["Enums"]["return_receipt_status"];
          issued_at?: string;
          issued_by?: string | null;
          issued_by_name: string;
          producer_name: string;
          producer_municipality: string;
          producer_cpf_cnpj?: string | null;
          destination_type: Database["public"]["Enums"]["appointment_destination"];
          location_name: string;
          location_municipality: string;
          location_address?: string | null;
          scheduled_date: string;
          items: Json;
          carrier_name?: string | null;
          carrier_document?: string | null;
          notes?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          cancelled_by_name?: string | null;
          received_signature?: string | null;
          delivered_signature?: string | null;
        };
        Update: {
          id?: string;
          appointment_id?: string;
          user_id?: string;
          receipt_year?: number;
          receipt_seq?: number;
          receipt_number?: string;
          verification_code?: string;
          status?: Database["public"]["Enums"]["return_receipt_status"];
          issued_at?: string;
          issued_by?: string | null;
          issued_by_name?: string;
          producer_name?: string;
          producer_municipality?: string;
          producer_cpf_cnpj?: string | null;
          destination_type?: Database["public"]["Enums"]["appointment_destination"];
          location_name?: string;
          location_municipality?: string;
          location_address?: string | null;
          scheduled_date?: string;
          items?: Json;
          carrier_name?: string | null;
          carrier_document?: string | null;
          notes?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          cancelled_by_name?: string | null;
          received_signature?: string | null;
          delivered_signature?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "return_receipts_appointment_id_fkey";
            columns: ["appointment_id"];
            isOneToOne: false;
            referencedRelation: "appointments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "return_receipts_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      push_subscriptions: {
        Row: {
          id: string;
          user_id: string;
          endpoint: string;
          p256dh: string;
          auth: string;
          user_agent: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          endpoint: string;
          p256dh: string;
          auth: string;
          user_agent?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          endpoint?: string;
          p256dh?: string;
          auth?: string;
          user_agent?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      /** "É Gestor ARISBA" (`arisba_admin`): escrita de RIs. */
      is_arisba_admin: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      /** Check-in do /admin: emite o Comprovante (só staff). Devolve `{ ok, receipt }` ou `{ ok: false, reason, ... }`. */
      check_in_appointment: {
        Args: {
          p_appointment_id: string;
          p_items: Json;
          p_received_signature: string;
          p_delivered_signature: string;
          p_carrier_name?: string | null;
          p_carrier_document?: string | null;
          p_notes?: string | null;
        };
        Returns: Json;
      };
      /** Verificação pública do Comprovante (anon): só situação, número, data, local, linhas, iniciais e município. */
      verify_return_receipt: {
        Args: { p_code: string };
        Returns: Json;
      };
      /** Desfaz o Check-in e cancela o Comprovante válido (só staff). */
      undo_check_in: {
        Args: { p_appointment_id: string };
        Returns: Json;
      };
      /** "É staff" (Gestor ou Operador ARISBA): Agendamentos, Check-in e leitura dos Produtores. */
      is_arisba_staff: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      /** D09: registra/reatribui o endpoint de push ao usuário logado (SECURITY DEFINER). */
      upsert_push_subscription: {
        Args: {
          p_endpoint: string;
          p_p256dh: string;
          p_auth: string;
          p_user_agent?: string | null;
        };
        Returns: string;
      };
    };
    Enums: {
      user_role: "producer" | "arisba_admin" | "arisba_operator";
      nfe_status: "active" | "returned";
      appointment_destination: "receiving_event" | "fixed_unit";
      appointment_status: "scheduled" | "checked_in" | "cancelled";
      return_receipt_status: "valid" | "cancelled";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type PublicSchema = Database["public"];

export type Tables<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"];
export type TablesInsert<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Insert"];
export type TablesUpdate<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Update"];
export type Enums<T extends keyof PublicSchema["Enums"]> = PublicSchema["Enums"][T];

/** Valores dos enums em runtime (mesmo formato do `Constants` gerado pelo Supabase CLI). */
export const Constants = {
  public: {
    Enums: {
      user_role: ["producer", "arisba_admin", "arisba_operator"],
      nfe_status: ["active", "returned"],
      appointment_destination: ["receiving_event", "fixed_unit"],
      appointment_status: ["scheduled", "checked_in", "cancelled"],
      return_receipt_status: ["valid", "cancelled"],
    },
  },
} as const satisfies {
  public: { Enums: { [K in keyof PublicSchema["Enums"]]: readonly PublicSchema["Enums"][K][] } };
};

/** Tabelas do schema `public` (usado no teste de consistência com as migrations). */
export const PUBLIC_TABLES = [
  "profiles",
  "nfe_records",
  "nfe_alert_logs",
  "receiving_events",
  "appointments",
  "receipts",
  "push_subscriptions",
  "return_receipts",
] as const satisfies readonly (keyof PublicSchema["Tables"])[];
