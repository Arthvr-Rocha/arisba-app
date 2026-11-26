import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { Database } from "@/lib/database.types";
import { ADMIN_APPOINTMENT_SELECT, ADMIN_PAGE_SIZE, createSupabaseAdminRepository } from "./admin-repository";

interface Call {
  table: string;
  steps: [string, ...unknown[]][];
}

/** Cliente falso encadeável: registra cada chamada e responde com `respond(call)`. */
function fakeSupabase(respond: (call: Call) => { data: unknown; error: unknown }) {
  const calls: Call[] = [];
  const client = {
    from(table: string) {
      const call: Call = { table, steps: [] };
      calls.push(call);
      const builder: Record<string, unknown> = {};
      for (const method of ["select", "insert", "update", "eq", "order", "range", "single"]) {
        builder[method] = (...args: unknown[]) => {
          call.steps.push([method, ...args]);
          return builder;
        };
      }
      builder.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve(respond(call)).then(resolve, reject);
      return builder;
    },
  };
  return { supabase: client as unknown as SupabaseClient<Database>, calls };
}

const stepsOf = (call: Call | undefined, method: string) => call?.steps.filter(([name]) => name === method) ?? [];

describe("createSupabaseAdminRepository", () => {
  it("embed do produtor nomeia a FK user_id (evita PGRST201) e não pede e-mail", () => {
    expect(ADMIN_APPOINTMENT_SELECT).toContain("profiles!appointments_user_id_fkey(");
    expect(ADMIN_APPOINTMENT_SELECT).not.toMatch(/profiles\(/);
    expect(ADMIN_APPOINTMENT_SELECT).not.toContain("checked_in_by_fkey");
    expect(ADMIN_APPOINTMENT_SELECT).not.toMatch(/email/i);
  });

  it("lista agendamentos paginando por range até a página vazia", async () => {
    const full = Array.from({ length: ADMIN_PAGE_SIZE }, (_, i) => ({ id: String(i) }));
    const { supabase, calls } = fakeSupabase((call) => {
      const [, from] = stepsOf(call, "range")[0] ?? [];
      return { data: from === 0 ? full : from === ADMIN_PAGE_SIZE ? [{ id: "ultimo" }] : [], error: null };
    });
    const result = await createSupabaseAdminRepository(supabase).listAppointments();
    expect(result.ok && result.data).toHaveLength(ADMIN_PAGE_SIZE + 1);
    expect(calls.map((call) => stepsOf(call, "range")[0])).toEqual([
      ["range", 0, ADMIN_PAGE_SIZE - 1],
      ["range", ADMIN_PAGE_SIZE, 2 * ADMIN_PAGE_SIZE - 1],
      ["range", ADMIN_PAGE_SIZE + 1, 2 * ADMIN_PAGE_SIZE],
    ]);
    expect(stepsOf(calls[0], "select")[0]).toEqual(["select", ADMIN_APPOINTMENT_SELECT]);
  });

  it("servidor com limite menor que a página (max_rows 500) não corta a lista", async () => {
    const dataset = Array.from({ length: 1201 }, (_, i) => ({ id: String(i) }));
    const { supabase } = fakeSupabase((call) => {
      const [, from, to] = (stepsOf(call, "range")[0] ?? []) as [string, number, number];
      return { data: dataset.slice(from, Math.min(to + 1, from + 500)), error: null };
    });
    const result = await createSupabaseAdminRepository(supabase).listAppointments();
    expect(result.ok && result.data.map((row) => row.id)).toEqual(dataset.map((row) => row.id));
  });

  it("lista todos os RIs (ativos e desativados): sem filtro de is_active", async () => {
    const { supabase, calls } = fakeSupabase(() => ({ data: [], error: null }));
    await createSupabaseAdminRepository(supabase).listEvents();
    expect(calls[0]?.table).toBe("receiving_events");
    expect(stepsOf(calls[0], "eq")).toEqual([]);
  });

  it("update de agendamento exige o status esperado e devolve null com 0 linhas", async () => {
    const { supabase, calls } = fakeSupabase(() => ({ data: [], error: null }));
    const result = await createSupabaseAdminRepository(supabase).updateAppointment("id-1", "scheduled", { status: "cancelled" });
    expect(result).toEqual({ ok: true, data: null });
    expect(stepsOf(calls[0], "update")).toEqual([["update", { status: "cancelled" }]]);
    expect(stepsOf(calls[0], "eq")).toEqual([
      ["eq", "id", "id-1"],
      ["eq", "status", "scheduled"],
    ]);
  });

  it("insert de RI usa .select().single() e propaga erro classificado", async () => {
    const { supabase, calls } = fakeSupabase(() => ({ data: null, error: { code: "42501", message: "RLS" } }));
    const result = await createSupabaseAdminRepository(supabase).insertEvent({
      municipality: "Una",
      location_name: "Sindicato",
      address: "Rua A, 10",
      event_date: "2026-12-15",
      start_time: "08:00",
      end_time: "12:00",
      notes: null,
    });
    expect(result).toEqual({ ok: false, kind: "rejected", message: "RLS" });
    expect(calls[0]?.steps.map(([name]) => name)).toEqual(["insert", "select", "single"]);
  });

  it("erro de rede vira retryable", async () => {
    const { supabase } = fakeSupabase(() => ({ data: null, error: { message: "Failed to fetch" } }));
    const result = await createSupabaseAdminRepository(supabase).updateEvent("id", { is_active: false });
    expect(result.ok === false && result.kind).toBe("retryable");
  });
});
