import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GuideContent } from "./guide-content";

/** Guia em abas (Fase 1.5): uma aba por etapa, todo o conteúdo no HTML estático (offline). */
const html = renderToStaticMarkup(<GuideContent />);

const tabs = [...html.matchAll(/<button[^>]*role="tab"[^>]*>/g)].map((match) => match[0]);
const panels = [...html.matchAll(/<section[^>]*role="tabpanel"[^>]*>/g)].map((match) => match[0]);

describe("Guia de Preparo em abas", () => {
  it("tem uma aba por etapa, e só a primeira começa selecionada", () => {
    expect(html).toContain('role="tablist"');
    expect(tabs).toHaveLength(5);
    expect(tabs.filter((tab) => tab.includes('aria-selected="true"'))).toHaveLength(1);
    expect(tabs[0]).toContain('aria-selected="true"');
  });

  it("todas as etapas ficam no HTML (funciona sem internet); as outras abas só ficam escondidas", () => {
    for (const title of [
      "1. Tríplice lavagem",
      "2. Lavagem sob pressão",
      "3. Não laváveis e flexíveis",
      "4. Tampas e embalagens secundárias",
      "5. Prazos e fiscalização",
    ]) {
      expect(html).toContain(title);
    }
    expect(panels).toHaveLength(5);
    expect(panels.filter((panel) => panel.includes("hidden"))).toHaveLength(4);
  });

  it("cada aba aponta para o seu painel e mostra quantos passos dela foram marcados", () => {
    tabs.forEach((tab, index) => {
      const controls = /aria-controls="([^"]+)"/.exec(tab)?.[1];
      expect(controls).toBeTruthy();
      expect(panels[index]).toContain(`id="${controls}"`);
    });
    // Tríplice lavagem tem 6 passos; nada marcado no início.
    expect(html).toMatch(/role="tab"[^>]*>[\s\S]*?0\/6/);
    expect(html).toContain("0 de 19 passos marcados");
  });
});
