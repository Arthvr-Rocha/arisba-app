import type { LocalReturnReceipt } from "@/lib/offline/db";

/** Comprovante de Devolução de teste (números gerados pela regra, sem dados reais). Só testes importam. */
export function returnReceiptFixture(overrides: Partial<LocalReturnReceipt> = {}): LocalReturnReceipt {
  return {
    id: "rr-1",
    appointment_id: "ag-1",
    user_id: "00000000-0000-4000-8000-0000000000aa",
    receipt_year: 2026,
    receipt_seq: 1,
    receipt_number: "ARISBA-2026-000001",
    verification_code: "ABCDE-FGHJK-MNPQR-STVWX-YZ0123",
    status: "valid",
    issued_at: "2026-12-10T13:45:00Z",
    issued_by: "op",
    issued_by_name: "Encarregado Teste",
    producer_name: "Produtor Teste",
    producer_municipality: "Itabuna",
    producer_cpf_cnpj: "52998224725",
    destination_type: "receiving_event",
    location_name: "Parque de Exposições",
    location_municipality: "Itabuna",
    location_address: "Av. Principal, s/n",
    scheduled_date: "2026-12-10",
    items: [
      { group: "lavavel_nao_contaminada", material: "pead", volume: "1", quantity: 63 },
      { group: "lavavel_nao_contaminada", material: "pead", kg: 12 },
      { group: "nao_lavavel_contaminada", material: "plastico_flexivel", kg: 2 },
    ],
    carrier_name: null,
    carrier_document: null,
    notes: null,
    cancelled_at: null,
    cancelled_by: null,
    cancelled_by_name: null,
    ...overrides,
  };
}
