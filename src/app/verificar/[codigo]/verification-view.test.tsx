import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { parseVerification } from "@/lib/receipts/verification";
import { VerificationView } from "./verification-view";

/** Resposta da RPC com campos proibidos "vazando": a tela nunca pode mostrá-los. */
const leaky = {
  found: true,
  status: "valid",
  receipt_number: "ARISBA-2026-000001",
  issued_at: "2026-12-10T13:45:00Z",
  location_name: "Parque de Exposições",
  location_municipality: "Itabuna",
  items: [
    { group: "lavavel_nao_contaminada", material: "pead", volume: "1", quantity: 63 },
    { group: "nao_lavavel_contaminada", material: "plastico_flexivel", kg: 2 },
  ],
  producer_initials: "P. T.",
  producer_municipality: "Itabuna",
  cancelled_at: null,
  producer_name: "Produtor Teste Completo",
  producer_cpf_cnpj: "52998224725",
  phone: "73999990000",
  carrier_name: "Portador Teste",
  received_signature: "M10 10 L80 60",
  verification_code: "ABCDE-FGHJK-MNPQR-STVWX-YZ0123",
};

describe("página /verificar (SSR)", () => {
  it("válido: situação, número, data, local, iniciais e volumes; nada proibido", () => {
    const html = renderToStaticMarkup(<VerificationView result={parseVerification(leaky)} />);
    expect(html).toContain("Comprovante VÁLIDO");
    expect(html).toContain("ARISBA-2026-000001");
    expect(html).toContain("10/12/2026 10:45");
    expect(html).toContain("Parque de Exposições — Itabuna");
    expect(html).toContain("P. T. (Itabuna)");
    expect(html).toContain("PEAD 1 L — 63 un");
    expect(html).toContain("Plástico flexível — 2 kg");
    for (const forbidden of ["Produtor Teste Completo", "52998224725", "529.982.247-25", "73999990000", "Portador Teste", "M10 10", "ABCDE-FGHJK"]) {
      expect(html, forbidden).not.toContain(forbidden);
    }
  });

  it("cancelado: CANCELADO em destaque e quando", () => {
    const html = renderToStaticMarkup(
      <VerificationView result={parseVerification({ ...leaky, status: "cancelled", cancelled_at: "2026-12-10T14:00:00Z" })} />,
    );
    expect(html).toContain("Comprovante CANCELADO");
    expect(html).toContain("cancelou este comprovante em 10/12/2026 11:00");
    expect(html).not.toContain("VÁLIDO");
  });

  it("não encontrado: mensagem clara, sem pistas", () => {
    const html = renderToStaticMarkup(<VerificationView result={parseVerification({ found: false })} />);
    expect(html).toContain("Comprovante não encontrado");
    expect(html).not.toContain("ARISBA-20");
  });

  it("indisponível (sem conexão com o banco): pede para tentar de novo", () => {
    const html = renderToStaticMarkup(<VerificationView result={{ kind: "not_found" }} unavailable />);
    expect(html).toContain("Não foi possível conferir agora");
    expect(html).not.toContain("Comprovante não encontrado");
  });
});
