import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  EVENT_UNA,
  adminAppointment,
  adminEvent,
  adminReceipt,
  fixedUnitAppointment,
} from "@/lib/admin/admin-fixtures.test-helpers";
import type { AdminRemoteRepository } from "@/lib/admin/admin-repository";
import { AdminService } from "@/lib/admin/admin-service";
import { AppointmentsPanel } from "./appointments-panel";
import { CheckInDialog, GroupAdder, mergeLine } from "./check-in-dialog";
import { EventFormDialog } from "./event-form-dialog";
import { EventsPanel } from "./events-panel";
import { ReceiptsPanel } from "./receipts-panel";
import { MunicipalityPicker } from "@/components/municipality-picker";

/** Fumaça de renderização (SSR): os painéis montam com dados reais de exemplo, sem erro de runtime. */
const now = () => new Date("2026-12-01T15:00:00Z");
const service = new AdminService({} as AdminRemoteRepository, { role: "arisba_admin", now });
const operatorService = new AdminService({} as AdminRemoteRepository, { role: "arisba_operator", now });

const events = [adminEvent(), adminEvent({ id: EVENT_UNA, municipality: "Una", location_name: "Sindicato Rural", is_active: false })];
const appointments = [
  adminAppointment({ id: "a1" }),
  adminAppointment({ id: "a2", status: "checked_in", checked_in_at: "2026-12-10T13:45:00Z" }),
  adminAppointment({ id: "a3", status: "cancelled" }),
  fixedUnitAppointment({ id: "a4", scheduled_date: "2026-12-02", notes: "=perigo" }),
];

describe("painéis do /admin (SSR)", () => {
  it("agendamentos: filtros, totais sem cancelados, ações por status e link tel:", () => {
    const html = renderToStaticMarkup(
      <AppointmentsPanel
        service={service}
        events={events}
        appointments={appointments}
        today="2026-12-01"
        online
        onAppointmentChanged={() => undefined}
      />,
    );
    expect(html).toContain("Exportar planilha (Excel)");
    expect(html).toContain("Nº do Comprovante");
    expect(html).toContain('placeholder="ex.: 1542 ou ARISBA-2026-001542"');
    expect(html).toContain("Unidade Fixa (Ilhéus-BA)");
    expect(html).toContain("Realizar check-in");
    expect(html).toContain("Desfazer check-in");
    expect(html).toContain("Cancelar agendamento");
    expect(html).toContain('href="tel:+5573999329734"');
    expect(html).toContain("Check-in em 10/12/2026 10:45 (horário da Bahia)");
    // Total sem cancelados: 3 agendamentos ativos × 13 embalagens.
    // O número anima na tela; o valor certo vai num <span class="sr-only"> (leitor de tela).
    expect(html).toMatch(/Total de embalagens<\/span><span[^>]*><span class="sr-only">39</);
  });

  it("lista vazia desabilita a exportação", () => {
    const html = renderToStaticMarkup(
      <AppointmentsPanel service={service} events={[]} appointments={[]} today="2026-12-01" online onAppointmentChanged={() => undefined} />,
    );
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Exportar planilha \(Excel\)/);
    expect(html).toContain("Nenhum agendamento com esses filtros.");
  });

  it("RIs: carga por RI, selo de status e sem botão de apagar", () => {
    const html = renderToStaticMarkup(
      <EventsPanel service={service} events={events} appointments={appointments} today="2026-12-01" online onChanged={async () => undefined} />,
    );
    expect(html).toContain("Parque de Exposições");
    expect(html).toContain("Ativo");
    expect(html).toContain("Desativar");
    expect(html).toContain("08:00 às 12:00");
    expect(html).toMatch(/<strong>2<\/strong> agendamentos ativos/);
    expect(html).not.toMatch(/Excluir|Apagar/);
  });

  it("Operador ARISBA: vê Agendamentos com Check-in, mas sem cancelar, sem planilha e sem ações de RI", () => {
    const appointmentsHtml = renderToStaticMarkup(
      <AppointmentsPanel
        service={operatorService}
        events={events}
        appointments={appointments}
        today="2026-12-01"
        online
        onAppointmentChanged={() => undefined}
      />,
    );
    expect(appointmentsHtml).toContain("Realizar check-in");
    expect(appointmentsHtml).toContain("Desfazer check-in");
    expect(appointmentsHtml).not.toContain("Exportar planilha");
    expect(appointmentsHtml).not.toContain("Cancelar agendamento");

    const eventsHtml = renderToStaticMarkup(
      <EventsPanel service={operatorService} events={events} appointments={appointments} today="2026-12-01" online onChanged={async () => undefined} />,
    );
    expect(eventsHtml).toContain("Parque de Exposições");
    expect(eventsHtml).toMatch(/<strong>2<\/strong> agendamentos ativos/);
    expect(eventsHtml).toContain("é com o Gestor ARISBA");
    expect(eventsHtml).not.toMatch(/Novo RI|>Editar<|>Desativar<|>Reativar</);
  });

  it("Check-in no formato do Talão: 3 grupos, volumes por botão, previsão e CPF/CNPJ para conferir", () => {
    const html = renderToStaticMarkup(
      <CheckInDialog
        service={service}
        staffName="Encarregado Teste"
        appointment={adminAppointment()}
        online
        onDone={() => undefined}
        onClose={() => undefined}
      />,
    );
    expect(html).toContain("Laváveis não contaminadas");
    expect(html).toContain("Laváveis contaminadas");
    expect(html).toContain("Não laváveis contaminadas");
    for (const label of ["PEAD", "COEX", "Metal", "Tampas", "Plástico flexível", "Papelão", "Tratamento de sementes"]) {
      expect(html).toContain(label);
    }
    expect(html).toContain("Volume (litros)");
    for (const volume of ["0,3", "0,5", "1", "5", "6", "10", "20", "30", "50"]) {
      expect(html).toContain(`aria-label="${volume} L"`);
      expect(html).toMatch(new RegExp(`aria-label="${volume} L"[^>]*>${volume}</button>`));
    }
    expect(html).toContain("Peso (kg)");
    // Kg em tudo: botão Kg junto dos volumes e escolha Unidades/Kg nas contaminadas.
    expect(html).toMatch(/aria-label="Em kg"[^>]*>Kg<\/button>/);
    expect(html).toMatch(/role="group" aria-label="Medida"/);
    expect(html).toMatch(/aria-pressed="true"[^>]*>Unidades<\/button>/);
    expect(html).toContain("529.982.247-25");
    expect(html).toMatch(/Previsão do Produtor: laváveis <strong>10<\/strong>/);
    expect(html).toContain("Quem entregou não é o Produtor? (Portador)");
    expect(html).not.toMatch(/<details[^>]*open/);
    // Assinaturas como no Talão: quem entregou (Produtor, sem Portador) e quem recebeu (logado).
    expect(html).toContain("Assinaturas (como no Talão)");
    expect(html).toContain("Devolvido por — José da Silva");
    expect(html).toContain("Recebido por — Encarregado Teste");
    expect(html.match(/<canvas/g)).toHaveLength(2);
    expect(html.match(/>Limpar</g)).toHaveLength(2);
    // Sem linhas, não dá para confirmar.
    expect(html).toMatch(/<button type="submit" disabled=""[^>]*>Confirmar Check-in e emitir Comprovante/);
  });

  it("linhas adicionadas aparecem logo abaixo do próprio grupo, com Remover", () => {
    const html = renderToStaticMarkup(
      <GroupAdder
        group="lavavel_nao_contaminada"
        lines={[
          { group: "lavavel_nao_contaminada", material: "pead", volume: "1", quantity: 63 },
          { group: "lavavel_nao_contaminada", material: "tampas", volume: "0.3", quantity: 5 },
        ]}
        onAdd={() => undefined}
        onRemove={() => undefined}
      />,
    );
    const adder = html.indexOf("+ Adicionar");
    const list = html.indexOf('aria-label="Adicionado em Laváveis não contaminadas"');
    expect(list).toBeGreaterThan(adder);
    expect(html).toContain("PEAD 1 L — 63 un");
    expect(html).toContain("Tampas 0,3 L — 5 un");
    expect(html).toContain('aria-label="Remover PEAD 1 L — 63 un"');
    // Grupo vazio não mostra lista.
    const empty = renderToStaticMarkup(
      <GroupAdder group="lavavel_contaminada" lines={[]} onAdd={() => undefined} onRemove={() => undefined} />,
    );
    expect(empty).not.toContain("Adicionado em");
  });

  it("kg das laváveis soma no kg do mesmo material e convive com as unidades", () => {
    const pead = { group: "lavavel_nao_contaminada", material: "pead", volume: "1", quantity: 63 } as const;
    const peadKg = { group: "lavavel_nao_contaminada", material: "pead", kg: 10 } as const;
    expect(mergeLine(mergeLine([pead], peadKg), { ...peadKg, kg: 2.5 })).toEqual([pead, { ...peadKg, kg: 12.5 }]);
  });

  it("mesma combinação adicionada de novo soma na linha existente", () => {
    const pead = { group: "lavavel_nao_contaminada", material: "pead", volume: "1", quantity: 60 } as const;
    const kg = { group: "nao_lavavel_contaminada", material: "papelao", kg: 1.1 } as const;
    expect(mergeLine(mergeLine([pead], { ...pead, quantity: 3 }), { ...pead, volume: "5", quantity: 2 })).toEqual([
      { ...pead, quantity: 63 },
      { ...pead, volume: "5", quantity: 2 },
    ]);
    expect(mergeLine([kg], { ...kg, kg: 0.2 })).toEqual([{ ...kg, kg: 1.3 }]);
  });

  it("lista mostra o Comprovante válido (número, quem recebeu, linhas, Portador) e o cancelado", () => {
    const withReceipt = adminAppointment({
      id: "c1",
      status: "checked_in",
      checked_in_at: "2026-12-10T13:45:00Z",
      receipts: [
        adminReceipt({ id: "old", receipt_number: "ARISBA-2026-000001", status: "cancelled", cancelled_at: "2026-12-10T13:40:00Z", cancelled_by_name: "Encarregado Teste" }),
        adminReceipt({ id: "new", receipt_number: "ARISBA-2026-000002", carrier_name: "Portador Teste", carrier_document: "12.345.678-9" }),
      ],
    });
    const undone = adminAppointment({
      id: "c2",
      receipts: [adminReceipt({ status: "cancelled", cancelled_at: "2026-12-10T14:00:00Z", cancelled_by_name: "Gerente Teste" })],
    });
    const html = renderToStaticMarkup(
      <AppointmentsPanel service={service} events={events} appointments={[withReceipt, undone]} today="2026-12-01" online onAppointmentChanged={() => undefined} />,
    );
    expect(html).toContain("ARISBA-2026-000002</strong> · válido");
    expect(html).toContain("Recebido por Encarregado Teste em 10/12/2026 10:45");
    expect(html).toContain("Devolvido por Portador Teste (12.345.678-9)");
    expect(html).toContain("PEAD 1 L — 63 un · Plástico flexível — 2 kg");
    expect(html).toContain('aria-label="Assinatura de quem entregou: Portador Teste"');
    expect(html).toContain('aria-label="Assinatura de quem recebeu: Encarregado Teste"');
    expect(html).toContain('d="M30 150 L120 100 L210 160 L300 110"');
    expect(html).toContain("Comprovante ARISBA-2026-000001 cancelado por Gerente Teste em 10/12/2026 11:00.");
    expect(html).not.toContain("ARISBA-2026-000001</strong> · válido");
  });

  it("Comprovante válido tem botão para abrir e salvar em PDF; o cancelado não", () => {
    const withReceipt = adminAppointment({
      id: "p1",
      status: "checked_in",
      checked_in_at: "2026-12-10T13:45:00Z",
      receipts: [adminReceipt({ receipt_number: "ARISBA-2026-000007" })],
    });
    const undone = adminAppointment({
      id: "p2",
      receipts: [adminReceipt({ receipt_number: "ARISBA-2026-000003", status: "cancelled", cancelled_at: "2026-12-10T14:00:00Z" })],
    });
    const html = renderToStaticMarkup(
      <AppointmentsPanel service={service} events={events} appointments={[withReceipt, undone]} today="2026-12-01" online onAppointmentChanged={() => undefined} />,
    );
    expect(html).toContain("Abrir comprovante / Salvar em PDF");
    expect(html).toContain('aria-label="Abrir o Comprovante ARISBA-2026-000007 para salvar em PDF ou imprimir"');
    expect(html).not.toContain("Abrir o Comprovante ARISBA-2026-000003");
  });

  it("aba Comprovantes: pesquisa, filtros, um card por Comprovante com PDF e total de peso em toneladas", () => {
    const withReceipts = [
      adminAppointment({
        id: "t1",
        status: "checked_in",
        receipts: [
          adminReceipt({
            id: "v1",
            receipt_number: "ARISBA-2026-000021",
            producer_name: "João Conceição",
            items: [
              { group: "lavavel_nao_contaminada", material: "pead", volume: "1", quantity: 63 },
              { group: "nao_lavavel_contaminada", material: "plastico_flexivel", kg: 2.35 },
            ],
          }),
          adminReceipt({ id: "c1", receipt_number: "ARISBA-2026-000020", status: "cancelled", cancelled_at: "2026-12-10T13:00:00Z" }),
        ],
      }),
      adminAppointment({
        id: "t2",
        status: "checked_in",
        receipts: [adminReceipt({ id: "v2", receipt_number: "ARISBA-2026-000022", items: [{ group: "lavavel_nao_contaminada", material: "pead", kg: 1200.1 }] })],
      }),
    ];
    const html = renderToStaticMarkup(<ReceiptsPanel appointments={withReceipts} today="2026-12-12" />);
    expect(html).toContain("Comprovantes de Devolução");
    expect(html).toMatch(/<input[^>]*type="search"/);
    expect(html).toContain("Pesquisar");
    expect(html).toContain("Situação");
    expect(html).toContain("João Conceição");
    expect(html).toContain("Peso: 2,35 kg");
    expect(html).toContain('aria-label="Abrir o Comprovante ARISBA-2026-000021 para salvar em PDF ou imprimir"');
    expect(html).toContain('aria-label="Abrir o Comprovante ARISBA-2026-000022 para salvar em PDF ou imprimir"');
    expect(html).not.toContain("ARISBA-2026-000020");
    expect(html).toContain("Total de peso recebido");
    expect(html).toContain("1,202 t");
    expect(html).toContain("1202,45 kg");
    expect(html).toContain("63 un registradas sem peso");
  });

  it("offline: ações bloqueadas", () => {
    const html = renderToStaticMarkup(
      <EventsPanel service={service} events={events} appointments={[]} today="2026-12-01" online={false} onChanged={async () => undefined} />,
    );
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>\+ Novo RI/);
  });

  it("seletor de município: nome acessível = rótulo + valor; fechado por padrão", () => {
    const empty = renderToStaticMarkup(<MunicipalityPicker id="m" labelId="m-rotulo" value="" onChange={() => undefined} />);
    expect(empty).toContain('aria-labelledby="m-rotulo m"');
    expect(empty).toContain('aria-expanded="false"');
    expect(empty).toContain("Escolha o município");
    expect(empty).not.toContain('role="listbox"');

    const chosen = renderToStaticMarkup(<MunicipalityPicker id="m" value="Itabuna" invalid onChange={() => undefined} />);
    expect(chosen).toContain(">Itabuna<");
    expect(chosen).toContain('data-invalid="true"');
    expect(chosen).not.toContain("aria-labelledby");
  });

  it("formulário de RI: CEP com teclado numérico, entre o local e o endereço", () => {
    const html = renderToStaticMarkup(
      <EventFormDialog service={service} event={null} appointments={[]} today="2026-12-01" online onSaved={() => undefined} onClose={() => undefined} />,
    );
    expect(html).toMatch(/<input[^>]*inputMode="numeric"[^>]*autoComplete="postal-code"[^>]*placeholder="00000-000"/i);
    expect(html).toContain("Digite o CEP para preencher município e endereço.");
    const order = [">Nome do local<", ">CEP <", ">Endereço<"].map((marker) => html.indexOf(marker));
    expect(order.every((index) => index > 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
});
