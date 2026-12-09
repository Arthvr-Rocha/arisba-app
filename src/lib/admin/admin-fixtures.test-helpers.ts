import type { AdminAppointment, AdminEvent, AdminReceipt } from "./admin-types";

/** Fixtures compartilhadas pelos testes do painel (não entra no bundle: só testes importam). */

export const EVENT_ITABUNA = "3f2b8c1e-9a4d-4e6b-8c2a-1d5e7f9a0b3c";
export const EVENT_UNA = "6a1d2c3b-4e5f-4a7b-9c8d-0e1f2a3b4c5d";

export function adminEvent(overrides: Partial<AdminEvent> = {}): AdminEvent {
  return {
    id: EVENT_ITABUNA,
    municipality: "Itabuna",
    location_name: "Parque de Exposições",
    address: "Av. Principal, s/n",
    event_date: "2026-12-10",
    start_time: "08:00:00",
    end_time: "12:00:00",
    notes: null,
    is_active: true,
    created_by: null,
    created_at: "2026-11-01T12:00:00Z",
    updated_at: "2026-11-01T12:00:00Z",
    ...overrides,
  };
}

let sequence = 0;

export function adminAppointment(overrides: Partial<AdminAppointment> = {}): AdminAppointment {
  sequence += 1;
  const base: AdminAppointment = {
    id: `00000000-0000-4000-8000-${String(sequence).padStart(12, "0")}`,
    user_id: "00000000-0000-4000-8000-0000000000aa",
    destination_type: "receiving_event",
    receiving_event_id: EVENT_ITABUNA,
    scheduled_date: "2026-12-10",
    vol_lavaveis: 10,
    vol_nao_lavaveis: 2,
    vol_tampas_secundarias: 1,
    status: "scheduled",
    checked_in_at: null,
    checked_in_by: null,
    notes: null,
    created_at: "2026-11-20T12:00:00Z",
    updated_at: "2026-11-20T12:00:00Z",
    producer: {
      id: "00000000-0000-4000-8000-0000000000aa",
      name: "José da Silva",
      municipality: "Itabuna",
      property_name: "Fazenda Boa Vista",
      phone: "73999329734",
      cpf_cnpj: "52998224725",
    },
    event: {
      id: EVENT_ITABUNA,
      municipality: "Itabuna",
      location_name: "Parque de Exposições",
      address: "Av. Principal, s/n",
      event_date: "2026-12-10",
      start_time: "08:00:00",
      end_time: "12:00:00",
      is_active: true,
    },
    receipts: [],
  };
  return { ...base, ...overrides };
}

/** Comprovante de Devolução de teste (números gerados, sem dados reais). */
export function adminReceipt(overrides: Partial<AdminReceipt> = {}): AdminReceipt {
  return {
    id: "r0000000-0000-4000-8000-000000000001",
    appointment_id: "a0000000-0000-4000-8000-000000000001",
    user_id: "u0000000-0000-4000-8000-000000000001",
    receipt_year: 2026,
    receipt_seq: 1,
    receipt_number: "ARISBA-2026-000001",
    verification_code: "K7M2P9QX",
    status: "valid",
    issued_at: "2026-12-10T13:45:00Z",
    issued_by: null,
    issued_by_name: "Encarregado Teste",
    producer_name: "Produtor Teste",
    producer_municipality: "Itabuna",
    producer_cpf_cnpj: "52998224725",
    destination_type: "receiving_event",
    location_name: "Parque de Exposições",
    location_municipality: "Itabuna",
    location_address: null,
    scheduled_date: "2026-12-10",
    cancelled_by: null,
    carrier_name: null,
    carrier_document: null,
    notes: null,
    cancelled_at: null,
    cancelled_by_name: null,
    received_signature: "M10 10 L80 60 L150 20 M200 40 L260 90",
    delivered_signature: "M30 150 L120 100 L210 160 L300 110",
    items: [
      { group: "lavavel_nao_contaminada", material: "pead", volume: "1", quantity: 63 },
      { group: "nao_lavavel_contaminada", material: "plastico_flexivel", kg: 2 },
    ],
    ...overrides,
  };
}

/** Agendamento na Unidade Fixa (sem RI). */
export function fixedUnitAppointment(overrides: Partial<AdminAppointment> = {}): AdminAppointment {
  return adminAppointment({ destination_type: "fixed_unit", receiving_event_id: null, event: null, ...overrides });
}
