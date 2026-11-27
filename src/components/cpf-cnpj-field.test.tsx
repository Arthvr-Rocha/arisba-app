import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CpfCnpjField } from "./cpf-cnpj-field";

describe("CpfCnpjField (SSR)", () => {
  it("duas opções, CPF marcado por padrão, máscara e tamanho de CPF", () => {
    const html = renderToStaticMarkup(<CpfCnpjField defaultKind="cpf" hint="Ajuda" />);
    expect(html).toContain('<input type="radio" class="sr-only" name="cpfCnpjKind" checked="" value="cpf"/>');
    expect(html).toContain('<input type="radio" class="sr-only" name="cpfCnpjKind" value="cnpj"/>');
    expect(html).toContain("Pessoa física");
    expect(html).toContain("Empresa");
    expect(html).toContain("Número do CPF");
    expect(html).toContain('placeholder="000.000.000-00"');
    expect(html).toContain('maxLength="14"');
  });

  it("CNPJ salvo: abre com CNPJ marcado e o número mascarado", () => {
    const html = renderToStaticMarkup(<CpfCnpjField defaultKind="cnpj" defaultValue="11222333000181" hint="Ajuda" />);
    expect(html).toContain('<input type="radio" class="sr-only" name="cpfCnpjKind" checked="" value="cnpj"/>');
    expect(html).toContain('<input type="radio" class="sr-only" name="cpfCnpjKind" value="cpf"/>');
    expect(html).toContain("Número do CNPJ");
    expect(html).toContain('value="11.222.333/0001-81"');
    expect(html).toContain('maxLength="18"');
  });

  it("erro aparece uma vez, ligado ao campo", () => {
    const html = renderToStaticMarkup(<CpfCnpjField defaultKind="cpf" hint="Ajuda" error="O CPF tem 11 números." />);
    expect(html.match(/O CPF tem 11 números\./g)).toHaveLength(1);
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('role="alert"');
  });
});
