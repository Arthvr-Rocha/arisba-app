import { describe, expect, it } from "vitest";
import { normalizeVerificationCode, parseVerification, verificationUrl } from "./verification";

describe("parseVerification (resposta da RPC pública)", () => {
  it("encontrado: só os campos permitidos, linhas validadas", () => {
    const result = parseVerification({
      found: true,
      status: "valid",
      receipt_number: "ARISBA-2026-000001",
      issued_at: "2026-12-10T13:45:00Z",
      location_name: "Parque de Exposições",
      location_municipality: "Itabuna",
      items: [
        { group: "lavavel_nao_contaminada", material: "pead", volume: "1", quantity: 63 },
        { group: "nao_lavavel_contaminada", material: "papelao", kg: 1.25 },
      ],
      producer_initials: "P. T.",
      producer_municipality: "Itabuna",
      cancelled_at: null,
      // Campo inesperado nunca chega à tela.
      producer_cpf_cnpj: "52998224725",
    });
    expect(result).toEqual({
      kind: "found",
      status: "valid",
      receiptNumber: "ARISBA-2026-000001",
      issuedAt: "2026-12-10T13:45:00Z",
      locationName: "Parque de Exposições",
      locationMunicipality: "Itabuna",
      items: [
        { group: "lavavel_nao_contaminada", material: "pead", volume: "1", quantity: 63 },
        { group: "nao_lavavel_contaminada", material: "papelao", kg: 1.25 },
      ],
      producerInitials: "P. T.",
      producerMunicipality: "Itabuna",
      cancelledAt: null,
    });
  });

  it("não encontrado ou resposta estranha: não encontrado", () => {
    expect(parseVerification({ found: false })).toEqual({ kind: "not_found" });
    expect(parseVerification(null)).toEqual({ kind: "not_found" });
    expect(parseVerification("x")).toEqual({ kind: "not_found" });
    expect(parseVerification({ found: true, status: "outro" })).toEqual({ kind: "not_found" });
  });

  it("cancelado mantém a situação e quando", () => {
    const result = parseVerification({
      found: true,
      status: "cancelled",
      receipt_number: "ARISBA-2026-000002",
      issued_at: "2026-12-10T13:45:00Z",
      location_name: "Unidade",
      location_municipality: "Ilhéus-BA",
      items: [],
      producer_initials: "J. S.",
      producer_municipality: "Una",
      cancelled_at: "2026-12-10T14:00:00Z",
    });
    expect(result.kind === "found" && [result.status, result.cancelledAt]).toEqual(["cancelled", "2026-12-10T14:00:00Z"]);
  });
});

describe("código e endereço do QR", () => {
  it("normaliza o que vem na URL (só letras e números do alfabeto, em maiúsculas)", () => {
    expect(normalizeVerificationCode("abcde-fghjk-mnpqr-stvwx-yz0123")).toBe("ABCDE-FGHJK-MNPQR-STVWX-YZ0123");
    expect(normalizeVerificationCode("%3Cscript%3E")).toBe("3CSCRIPT3E");
    expect(normalizeVerificationCode("x".repeat(200)).length).toBeLessThanOrEqual(40);
  });

  it("endereço do QR usa o domínio do app e o código", () => {
    expect(verificationUrl("https://arisba-app-arisbna.vercel.app", "ABCDE-FGHJK-MNPQR-STVWX-YZ0123")).toBe(
      "https://arisba-app-arisbna.vercel.app/verificar/ABCDE-FGHJK-MNPQR-STVWX-YZ0123",
    );
    expect(verificationUrl("https://exemplo.app/", "AB")).toBe("https://exemplo.app/verificar/AB");
  });
});
