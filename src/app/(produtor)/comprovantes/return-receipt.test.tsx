import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { returnReceiptFixture } from "@/lib/receipts/return-receipt.test-helpers";
import { ReturnReceiptCard } from "./return-receipt-card";
import { ReturnReceiptSheet } from "@/components/return-receipt-document";

describe("Comprovante de Devolução na Carteira (SSR)", () => {
  it("cartão: selo da ARISBA, número, local, linhas, quem recebeu, guarda e botão de PDF", () => {
    const html = renderToStaticMarkup(
      <ReturnReceiptCard
        receipt={returnReceiptFixture({ carrier_name: "Portador Teste" })}
        today="2026-12-15"
        onOpen={() => undefined}
        origin="https://app.teste"
      />,
    );
    expect(html).toContain("Emitido pela ARISBA");
    expect(html).toContain("Válido");
    expect(html).toContain("ARISBA-2026-000001");
    expect(html).toContain("10/12/2026 10:45 · Parque de Exposições — Itabuna");
    expect(html).toContain("PEAD 1 L — 63 un · PEAD — 12 kg");
    expect(html).toContain("Recebido por <strong>Encarregado Teste</strong>");
    expect(html).toContain("Devolvido por <strong>Portador Teste</strong>");
    expect(html).toContain("Guardar até 10/12/2027");
    expect(html).toContain("Abrir comprovante / Salvar em PDF");
    // QR do Código de Verificação, gerado no aparelho, apontando para a página pública.
    expect(html).toContain('aria-label="QR para conferir o comprovante: https://app.teste/verificar/ABCDE-FGHJK-MNPQR-STVWX-YZ0123"');
    expect(html).not.toContain("órgãos fiscalizadores");
    expect(html).not.toMatch(/ADAB/);
  });

  it("cancelado: selo CANCELADO, aviso de que não vale e sem prazo de guarda", () => {
    const html = renderToStaticMarkup(
      <ReturnReceiptCard
        receipt={returnReceiptFixture({ status: "cancelled", cancelled_at: "2026-12-10T14:00:00Z", cancelled_by_name: "Gerente Teste" })}
        today="2026-12-15"
        onOpen={() => undefined}
      />,
    );
    expect(html).toContain("CANCELADO");
    expect(html).toContain("A ARISBA cancelou este comprovante por Gerente Teste em 10/12/2026 11:00.");
    expect(html).not.toContain("Guardar até");
  });

  it("aviso das laváveis contaminadas (texto do Talão, sem citar a ADAB)", () => {
    const html = renderToStaticMarkup(
      <ReturnReceiptCard
        receipt={returnReceiptFixture({ items: [{ group: "lavavel_contaminada", material: "metal", kg: 3 }] })}
        today="2026-12-15"
        onOpen={() => undefined}
      />,
    );
    expect(html).toContain("ficarão à disposição dos órgãos fiscalizadores");
    expect(html).not.toMatch(/ADAB/);
  });

  it("folha de impressão no formato do Talão: cabeçalho, número, Produtor, CPF/CNPJ, quadros, recebido/devolvido", () => {
    const html = renderToStaticMarkup(
      <ReturnReceiptSheet
        receipt={returnReceiptFixture({ carrier_name: "Portador Teste", carrier_document: "12.345.678-9", notes: "Tudo certo" })}
        today="2026-12-15"
        origin="https://app.teste"
      />,
    );
    expect(html).toContain("Comprovante de Devolução");
    expect(html).toContain("ARISBA-2026-000001");
    expect(html).toContain("Produtor Teste");
    expect(html).toContain("529.982.247-25");
    expect(html).toContain("Embalagens laváveis não contaminadas");
    expect(html).toContain("Total: 63 un + 12 kg");
    expect(html).toContain("Embalagens não laváveis contaminadas");
    expect(html).toContain("Recebido por: </dt><dd class=\"inline\">Encarregado Teste");
    expect(html).toContain("Portador Teste · CPF/RG 12.345.678-9");
    expect(html).toContain("Tudo certo");
    expect(html).toContain("até 10/12/2027");
    expect(html).not.toContain("CANCELADO");
    // Assinaturas como no Talão, embaixo de cada nome.
    expect(html).toContain('aria-label="Assinatura — Devolvido por: Portador Teste"');
    expect(html).toContain('aria-label="Assinatura — Recebido por: Encarregado Teste"');
    expect(html).toContain('d="M10 10 L80 60 L150 20 M200 40 L260 90"');
    // QR e código de verificação impressos para conferência.
    expect(html).toContain("verificar/ABCDE-FGHJK-MNPQR-STVWX-YZ0123");
    expect(html).toContain(">ABCDE-FGHJK-MNPQR-STVWX-YZ0123<");
  });

  it("Comprovante antigo, sem assinaturas, não mostra quadro vazio", () => {
    const html = renderToStaticMarkup(
      <ReturnReceiptSheet receipt={returnReceiptFixture({ received_signature: null, delivered_signature: null })} today="2026-12-15" />,
    );
    expect(html).not.toContain("Assinatura —");
  });

  it("folha de impressão de cancelado traz CANCELADO em destaque", () => {
    const html = renderToStaticMarkup(
      <ReturnReceiptSheet receipt={returnReceiptFixture({ status: "cancelled", cancelled_at: "2026-12-10T14:00:00Z" })} today="2026-12-15" />,
    );
    expect(html).toContain(">CANCELADO<");
    expect(html).toContain("não vale como prova de devolução");
  });
});
