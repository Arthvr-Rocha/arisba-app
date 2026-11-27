import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EVENT_UNA, adminAppointment, adminEvent, fixedUnitAppointment } from "@/lib/admin/admin-fixtures.test-helpers";
import type { AdminRemoteRepository } from "@/lib/admin/admin-repository";
import { AdminService } from "@/lib/admin/admin-service";
import { AppointmentsPanel } from "./appointments-panel";
import { EventFormDialog } from "./event-form-dialog";
import { EventsPanel } from "./events-panel";
import { MunicipalityPicker } from "./municipality-picker";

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
    expect(html).toContain("Unidade Fixa (Ilhéus-BA)");
    expect(html).toContain("Realizar check-in");
    expect(html).toContain("Desfazer check-in");
    expect(html).toContain("Cancelar agendamento");
    expect(html).toContain('href="tel:+5573999329734"');
    expect(html).toContain("Check-in em 10/12/2026 10:45 (horário da Bahia)");
    // Total sem cancelados: 3 agendamentos ativos × 13 embalagens.
    expect(html).toMatch(/Total de embalagens<\/span><span[^>]*>39</);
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
