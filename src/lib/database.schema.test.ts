import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Constants, PUBLIC_TABLES, type Database } from "./database.types";

/**
 * Verificação estática das migrations (sem Docker/Postgres):
 * lê os .sql, remove comentários e confere regras críticas de segurança.
 */
const MIGRATIONS_DIR = fileURLToPath(new URL("../../supabase/migrations/", import.meta.url));

const migrationFiles = readdirSync(MIGRATIONS_DIR)
  .filter((file) => file.endsWith(".sql"))
  .sort();

/** SQL de todas as migrations, sem comentários `--`, minúsculo e com espaços colapsados. */
const sql = migrationFiles
  .map((file) => readFileSync(`${MIGRATIONS_DIR}${file}`, "utf8"))
  .join("\n")
  .replace(/--[^\n]*/g, " ")
  .toLowerCase()
  .replace(/\s+/g, " ");

function allMatches(pattern: RegExp): RegExpExecArray[] {
  return [...sql.matchAll(pattern)];
}

/**
 * Cabeçalho + corpo de `create [or replace] function public.<name>(<params>) ... as $$ ... $$`.
 * Com `create or replace` em mais de uma migration, vale a ÚLTIMA (a que fica no banco).
 */
function functionDefinition(name: string): string {
  const matches = [...sql.matchAll(new RegExp(`create (?:or replace )?function public\\.${name}\\(([^)]*)\\)(.*?)\\$\\$(.*?)\\$\\$`, "g"))];
  const match = matches.at(-1);
  if (!match) throw new Error(`Função public.${name} não encontrada nas migrations`);
  return `${match[2] ?? ""} ${match[3] ?? ""}`;
}

/** Funções `create function public.<nome>(...)` declaradas SECURITY DEFINER (com ou sem parâmetros). Lista fechada no teste. */
const securityDefinerFunctions = allMatches(/create (?:or replace )?function public\.(\w+)\(([^)]*)\)(.*?)\$\$/g)
  .filter((m) => (m[3] ?? "").includes("security definer"))
  .map((m) => ({ name: m[1] ?? "", header: m[3] ?? "" }));

interface Policy {
  name: string;
  table: string;
  command: string;
  /** Resto da declaração (`to ... using (...) with check (...)`). */
  body: string;
}

const policies: Policy[] = allMatches(
  /create policy (\w+) on ([\w.]+)(?: as \w+)?(?: for (select|insert|update|delete|all))?([^;]*);/g,
).map((m) => ({ name: m[1] ?? "", table: m[2] ?? "", command: m[3] ?? "all", body: m[4] ?? "" }));

/**
 * Policies que ficam no banco depois de todas as migrations, em ordem:
 * `create policy` acrescenta, `drop policy [if exists]` remove (mesmo nome + tabela).
 */
const effectivePolicies: Policy[] = (() => {
  const result = new Map<string, Policy>();
  const statements = allMatches(
    /(create|drop) policy (?:if exists )?(\w+) on ([\w.]+)(?: as \w+)?(?: for (select|insert|update|delete|all))?([^;]*);/g,
  );
  for (const m of statements) {
    const key = `${m[3] ?? ""}.${m[2] ?? ""}`;
    if (m[1] === "drop") result.delete(key);
    else result.set(key, { name: m[2] ?? "", table: m[3] ?? "", command: m[4] ?? "all", body: m[5] ?? "" });
  }
  return [...result.values()];
})();

function effectivePoliciesOn(table: string, command?: string): Policy[] {
  return effectivePolicies.filter((p) => p.table === `public.${table}` && (command === undefined || p.command === command));
}

const createdTables = allMatches(/create table public\.(\w+)/g).map((m) => m[1]);

describe("migrations: arquivos", () => {
  it("existem as migrations (D03, GRANTs, D09, papel Operador, CPF/CNPJ, Comprovante) em ordem", () => {
    expect(migrationFiles).toEqual([
      "202611240001_initial_schema.sql",
      "202611240002_rls_and_storage.sql",
      "202611250001_explicit_grants.sql",
      "202611250002_upsert_push_subscription.sql",
      "202611270001_add_arisba_operator_role.sql",
      "202611270002_arisba_staff_policies.sql",
      "202611270003_profile_cpf_cnpj.sql",
      "202611270004_return_receipts.sql",
      "202611270005_receipt_items_kg.sql",
      "202611270006_receipt_signatures.sql",
      "202611270007_verify_return_receipt.sql",
    ]);
  });

  it("ALTER TYPE ... ADD VALUE fica sozinho na sua migration (valor novo não pode ser usado na mesma transação)", () => {
    const raw = readFileSync(`${MIGRATIONS_DIR}202611270001_add_arisba_operator_role.sql`, "utf8")
      .replace(/--[^\n]*/g, " ")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
    expect(raw).toBe("alter type public.user_role add value if not exists 'arisba_operator';");
  });
});

describe("migrations: GRANTs explícitos", () => {
  /** Privilégios concedidos a uma role por tabela, a partir dos `grant ... to <role>`. */
  function grantsFor(role: string): Map<string, string> {
    const result = new Map<string, string>();
    for (const m of allMatches(/grant ([^;]*?) on table ([^;]*?) to ([^;]*?);/g)) {
      const roles = (m[3] ?? "").split(",").map((r) => r.trim());
      if (!roles.includes(role)) continue;
      for (const table of (m[2] ?? "").split(",").map((t) => t.trim().replace(/^public\./, ""))) {
        result.set(table, `${result.get(table) ?? ""} ${m[1] ?? ""}`.trim());
      }
    }
    return result;
  }

  it("anon não recebe nenhum privilégio de tabela", () => {
    expect(grantsFor("anon").size).toBe(0);
    expect(sql).toMatch(/revoke all on table [^;]* from anon, authenticated;/);
  });

  it.each([...PUBLIC_TABLES])("authenticated tem privilégio declarado em %s", (table) => {
    expect(grantsFor("authenticated").get(table)).toBeTruthy();
  });

  it("profiles: authenticated só atualiza campos do onboarding e o CPF/CNPJ (nunca role/id)", () => {
    const profileGrants = grantsFor("authenticated").get("profiles") ?? "";
    expect(profileGrants).toContain("update (name, municipality, property_name, phone)");
    expect(profileGrants).toContain("update (cpf_cnpj)");
    expect(profileGrants).not.toMatch(/update \([^)]*\b(role|id)\b/);
    expect(profileGrants).not.toMatch(/update\s*(,|$)/);
    expect(profileGrants).not.toMatch(/\b(insert|delete|all)\b/);
  });

  it("nfe_alert_logs: authenticated só lê", () => {
    expect(grantsFor("authenticated").get("nfe_alert_logs")).toBe("select");
  });

  it("appointments: sem DELETE pela API", () => {
    expect(grantsFor("authenticated").get("appointments")).not.toMatch(/\bdelete\b/);
  });

  it.each([...PUBLIC_TABLES])("service_role tem acesso total a %s", (table) => {
    expect(grantsFor("service_role").get(table)).toBe("all");
  });
});

describe("migrations: tabelas e tipos", () => {
  it("cria exatamente as tabelas públicas tipadas em database.types.ts", () => {
    expect([...createdTables].sort()).toEqual([...PUBLIC_TABLES].sort());
  });

  it("PUBLIC_TABLES cobre todas as tabelas do tipo Database", () => {
    type PublicTable = (typeof PUBLIC_TABLES)[number];
    const covered: Exclude<keyof Database["public"]["Tables"], PublicTable> extends never ? true : false = true;
    expect(covered).toBe(true);
  });

  it.each(Object.entries(Constants.public.Enums))("enum %s igual ao SQL (create type + alter type add value)", (enumName, values) => {
    const match = new RegExp(`create type public\\.${enumName} as enum \\(([^)]*)\\)`).exec(sql);
    expect(match, `enum ${enumName} ausente no SQL`).not.toBeNull();
    const created = (match?.[1] ?? "").split(",").map((v) => v.trim().replace(/'/g, ""));
    // ADD VALUE sem BEFORE/AFTER acrescenta no fim, na ordem das migrations.
    const added = allMatches(
      new RegExp(`alter type public\\.${enumName} add value (?:if not exists )?'(\\w+)'( before| after)?`, "g"),
    ).map((m) => {
      expect(m[2], `ADD VALUE com BEFORE/AFTER em ${enumName}: ajuste este teste`).toBeUndefined();
      return m[1] ?? "";
    });
    expect([...created, ...added]).toEqual([...values]);
  });

  it("profiles.cpf_cnpj: opcional, só dígitos, 11 (CPF) ou 14 (CNPJ)", () => {
    expect(sql).toContain("alter table public.profiles add column cpf_cnpj text,");
    expect(sql).toContain(
      "add constraint profiles_cpf_cnpj_format check (cpf_cnpj is null or cpf_cnpj ~ '^([0-9]{11}|[0-9]{14})$')",
    );
  });

  it("due_date é coluna gerada emission_date + 365", () => {
    expect(sql).toContain("due_date date generated always as (emission_date + 365) stored");
  });

  it("índice único parcial evita NF-e duplicada por produtor", () => {
    expect(sql).toMatch(
      /create unique index \w+ on public\.nfe_records \(user_id, ch_nfe\) where ch_nfe is not null/,
    );
  });
});

describe("migrations: RLS", () => {
  it.each([...PUBLIC_TABLES])("%s tem RLS habilitado", (table) => {
    expect(sql).toContain(`alter table public.${table} enable row level security`);
  });

  it.each([...PUBLIC_TABLES])("%s tem ao menos uma policy explícita", (table) => {
    expect(policies.some((p) => p.table === `public.${table}`)).toBe(true);
  });

  it("toda policy de public é restrita ao papel authenticated (nada para anon)", () => {
    const declarations = allMatches(/create policy \w+ on public\.\w+ (.*?);/g).map((m) => m[1] ?? "");
    expect(declarations.length).toBeGreaterThan(0);
    for (const declaration of declarations) {
      expect(declaration).toMatch(/\bto authenticated\b/);
    }
  });

  it("nfe_alert_logs não tem policy de escrita (somente SELECT)", () => {
    const alertPolicies = policies.filter((p) => p.table === "public.nfe_alert_logs");
    expect(alertPolicies.length).toBeGreaterThan(0);
    expect(alertPolicies.every((p) => p.command === "select")).toBe(true);
  });

  it("profiles não tem policy de INSERT/DELETE via API", () => {
    const commands = policies.filter((p) => p.table === "public.profiles").map((p) => p.command);
    expect(commands).not.toContain("insert");
    expect(commands).not.toContain("delete");
    expect(commands).not.toContain("all");
  });

  it("profiles: staff (Gestor ou Operador) lê todos; nenhuma policy efetiva só de Gestor", () => {
    const select = effectivePoliciesOn("profiles", "select");
    expect(select.map((p) => p.name).sort()).toEqual(["profiles_select_own", "profiles_select_staff"]);
    expect(select.find((p) => p.name === "profiles_select_staff")?.body).toContain("using (public.is_arisba_staff())");
    expect(effectivePoliciesOn("profiles").some((p) => p.body.includes("is_arisba_admin"))).toBe(false);
  });

  it("appointments: staff lê todos e faz/desfaz Check-in (UPDATE com using + with check)", () => {
    expect(effectivePoliciesOn("appointments", "select").map((p) => p.name).sort()).toEqual([
      "appointments_select_own",
      "appointments_select_staff",
    ]);
    expect(effectivePoliciesOn("appointments", "update").map((p) => p.name).sort()).toEqual([
      "appointments_update_own_cancel",
      "appointments_update_staff",
    ]);
    const update = effectivePoliciesOn("appointments", "update").find((p) => p.name === "appointments_update_staff");
    expect(update?.body).toContain("using (public.is_arisba_staff()) with check (public.is_arisba_staff())");
    expect(effectivePoliciesOn("appointments").some((p) => p.body.includes("is_arisba_admin"))).toBe(false);
  });

  it("receiving_events: staff lê todos (inclusive inativos); escrita só do Gestor", () => {
    expect(effectivePoliciesOn("receiving_events", "select").map((p) => p.name).sort()).toEqual([
      "receiving_events_select_active",
      "receiving_events_select_staff",
    ]);
    expect(effectivePoliciesOn("receiving_events", "select").find((p) => p.name === "receiving_events_select_staff")?.body).toContain(
      "using (public.is_arisba_staff())",
    );

    const writes = effectivePoliciesOn("receiving_events").filter((p) => p.command !== "select");
    expect(writes.map((p) => p.command).sort()).toEqual(["delete", "insert", "update"]);
    for (const policy of writes) {
      expect(policy.body, policy.name).not.toContain("is_arisba_staff");
      expect(policy.body, policy.name).toMatch(/(using|with check) \(public\.is_arisba_admin\(\)\)/);
    }
    expect(writes.find((p) => p.command === "update")?.body).toContain(
      "using (public.is_arisba_admin()) with check (public.is_arisba_admin())",
    );
  });

  it("nenhuma policy efetiva dá escrita ao Operador fora de appointments", () => {
    const staffWrites = effectivePolicies.filter((p) => p.command !== "select" && p.body.includes("is_arisba_staff"));
    expect(staffWrites.map((p) => `${p.table}.${p.name}`)).toEqual(["public.appointments.appointments_update_staff"]);
  });

  it("appointments: INSERT do Produtor exige CPF/CNPJ no próprio perfil (e mantém as regras do D03)", () => {
    const inserts = effectivePoliciesOn("appointments", "insert");
    expect(inserts.map((p) => p.name)).toEqual(["appointments_insert_own"]);
    const body = inserts[0]?.body ?? "";
    expect(body).toContain(
      "exists ( select 1 from public.profiles p where p.id = (select auth.uid()) and p.cpf_cnpj is not null )",
    );
    expect(body).toContain("user_id = (select auth.uid())");
    expect(body).toContain("and status = 'scheduled'");
    expect(body).toContain("and checked_in_at is null and checked_in_by is null");
    expect(body).toContain("and e.is_active and e.event_date = appointments.scheduled_date");
    // A regra é só para Agendamento novo: nenhuma policy de UPDATE/SELECT olha o CPF/CNPJ.
    expect(effectivePoliciesOn("appointments").filter((p) => p.body.includes("cpf_cnpj")).map((p) => p.name)).toEqual([
      "appointments_insert_own",
    ]);
  });

  it("produtor só atualiza agendamento de 'scheduled' para 'cancelled'", () => {
    expect(sql).toMatch(
      /create policy appointments_update_own_cancel on public\.appointments for update to authenticated using \(user_id = \(select auth\.uid\(\)\) and status = 'scheduled'\) with check \(user_id = \(select auth\.uid\(\)\) and status = 'cancelled'\)/,
    );
    expect(sql).toMatch(/create trigger appointments_guard_update before update on public\.appointments/);
  });
});

describe("migrations: funções SECURITY DEFINER", () => {
  it("is_arisba_admin é STABLE, SECURITY DEFINER e fixa search_path = public", () => {
    const definition = functionDefinition("is_arisba_admin");
    expect(definition).toContain("stable");
    expect(definition).toContain("security definer");
    expect(definition).toContain("set search_path = public");
    expect(definition).toContain("role = 'arisba_admin'");
    expect(definition).not.toContain("arisba_operator");
  });

  it("is_arisba_staff é STABLE, SECURITY DEFINER, fixa search_path = public e aceita Gestor ou Operador", () => {
    const definition = functionDefinition("is_arisba_staff");
    expect(definition).toContain("stable");
    expect(definition).toContain("security definer");
    expect(definition).toContain("set search_path = public");
    expect(definition).toContain("where id = (select auth.uid()) and role in ('arisba_admin', 'arisba_operator')");
    expect(sql).toMatch(/revoke execute on function public\.is_arisba_staff\(\) from public, anon;/);
    expect(sql).toMatch(/grant execute on function public\.is_arisba_staff\(\) to authenticated, service_role;/);
  });

  it("guard_appointment_update (versão final) usa is_arisba_staff: Operador não toma 42501 no Check-in", () => {
    const definition = functionDefinition("guard_appointment_update");
    expect(definition).not.toContain("security definer");
    expect(definition).toContain("if public.is_arisba_staff() then");
    expect(definition).toContain("o produtor só pode cancelar um agendamento ainda agendado.");
  });

  it("guard_appointment_update: Check-in e desfazer só pelas RPCs (staff não entra nem sai de checked_in por UPDATE)", () => {
    const definition = functionDefinition("guard_appointment_update");
    expect(definition).toMatch(
      /if \(new\.status = 'checked_in'\) is distinct from \(old\.status = 'checked_in'\) then raise exception '[^']+' using errcode = '42501'/,
    );
    // Carimbo preservado: só as RPCs (dono da função) mexem em checked_in_at/by.
    expect(definition).toContain("new.checked_in_at := old.checked_in_at; new.checked_in_by := old.checked_in_by;");
    expect(definition).not.toContain("new.checked_in_at := now()");
  });

  it("guard_appointment_update: só o Gestor cancela ou mexe em Agendamento cancelado (Operador toma 42501)", () => {
    const definition = functionDefinition("guard_appointment_update");
    expect(definition).toMatch(
      /if \(old\.status = 'cancelled' or new\.status = 'cancelled'\) and not public\.is_arisba_admin\(\) then raise exception '[^']+' using errcode = '42501'/,
    );
    // A trava vem dentro do ramo de staff, antes de preservar o carimbo de Check-in.
    const staffBranch = definition.indexOf("if public.is_arisba_staff() then");
    const cancelLock = definition.indexOf("and not public.is_arisba_admin()");
    const stamp = definition.indexOf("new.checked_in_at := old.checked_in_at");
    expect(staffBranch).toBeGreaterThan(-1);
    expect(cancelLock).toBeGreaterThan(staffBranch);
    expect(stamp).toBeGreaterThan(cancelLock);
    // is_arisba_admin só aparece nessa trava: o resto do ramo segue "é staff".
    expect(definition.split("is_arisba_admin").length - 1).toBe(1);
  });

  it("handle_new_user é SECURITY DEFINER com search_path e cria perfil 'producer'", () => {
    const definition = functionDefinition("handle_new_user");
    expect(definition).toContain("security definer");
    expect(definition).toContain("set search_path = public");
    expect(definition).toContain("values (new.id, 'producer')");
    expect(sql).toMatch(/create trigger on_auth_user_created after insert on auth\.users/);
  });

  it("encontra as 7 funções SECURITY DEFINER (lista fechada, com e sem parâmetros)", () => {
    expect([...new Set(securityDefinerFunctions.map((f) => f.name))].sort()).toEqual([
      "check_in_appointment",
      "handle_new_user",
      "is_arisba_admin",
      "is_arisba_staff",
      "undo_check_in",
      "upsert_push_subscription",
      "verify_return_receipt",
    ]);
  });

  it("toda função SECURITY DEFINER fixa o search_path", () => {
    for (const fn of securityDefinerFunctions) {
      expect(fn.header, `${fn.name} sem search_path`).toContain("set search_path = public");
    }
  });

  /** Única função aberta a quem não está logado: a verificação pública do Comprovante (ticket 06). */
  const PUBLIC_FUNCTIONS = ["verify_return_receipt"];

  it("toda função SECURITY DEFINER revoga EXECUTE de public (e de anon, salvo a verificação pública)", () => {
    for (const fn of securityDefinerFunctions) {
      const revoke = new RegExp(`revoke execute on function public\\.${fn.name}\\([^)]*\\) from ([^;]*);`).exec(sql);
      expect(revoke, `${fn.name} sem revoke execute`).not.toBeNull();
      const roles = (revoke?.[1] ?? "").split(",").map((role) => role.trim());
      expect(roles).toContain("public");
      if (!PUBLIC_FUNCTIONS.includes(fn.name)) expect(roles, fn.name).toContain("anon");
    }
  });

  it("só a verificação pública concede EXECUTE para anon; nenhuma para public", () => {
    for (const m of allMatches(/grant execute on function public\.(\w+)\([^)]*\) to ([^;]*);/g)) {
      const roles = (m[2] ?? "").split(",").map((role) => role.trim());
      if (!PUBLIC_FUNCTIONS.includes(m[1] ?? "")) expect(roles, `${m[1]} concedida a anon`).not.toContain("anon");
      expect(roles).not.toContain("public");
    }
  });

  it("upsert_push_subscription: sessão obrigatória, user_id de auth.uid() e reatribuição do endpoint", () => {
    const definition = functionDefinition("upsert_push_subscription");
    expect(definition).toContain("security definer");
    expect(definition).toContain("set search_path = public");
    expect(definition).toContain("v_user_id uuid := (select auth.uid())");
    expect(definition).toMatch(/if v_user_id is null then raise exception '[^']+' using errcode = '42501'/);
    expect(definition).toContain("values (v_user_id, p_endpoint, p_p256dh, p_auth,");
    expect(definition).toContain("on conflict (endpoint) do update set user_id = excluded.user_id");
    expect(definition).toContain("p_endpoint !~ '^https://'");
    expect(sql).toMatch(
      /grant execute on function public\.upsert_push_subscription\(text, text, text, text\) to authenticated, service_role;/,
    );
  });

  it("trigger anti-escalação bloqueia troca de role por anon/authenticated", () => {
    const definition = functionDefinition("prevent_profile_privilege_escalation");
    expect(definition).not.toContain("security definer");
    expect(definition).toContain("current_user in ('anon', 'authenticated')");
    expect(definition).toContain("new.role is distinct from old.role");
  });
});

describe("migrations: Comprovante de Devolução (tickets 03 e 04)", () => {
  it("return_receipts: RLS, Produtor lê os próprios, staff lê todos, ninguém escreve pela API", () => {
    expect(sql).toContain("alter table public.return_receipts enable row level security");
    const receiptPolicies = effectivePoliciesOn("return_receipts");
    expect(receiptPolicies.map((p) => `${p.name}:${p.command}`).sort()).toEqual([
      "return_receipts_select_own:select",
      "return_receipts_select_staff:select",
    ]);
    expect(receiptPolicies.find((p) => p.name === "return_receipts_select_own")?.body).toContain("using (user_id = (select auth.uid()))");
    expect(receiptPolicies.find((p) => p.name === "return_receipts_select_staff")?.body).toContain("using (public.is_arisba_staff())");
    expect(sql).toContain("revoke all on table public.return_receipts from anon, authenticated;");
    expect(sql).toContain("grant select on table public.return_receipts to authenticated;");
    expect(sql).not.toMatch(/grant [^;]*(insert|update|delete|all)[^;]* on table public\.return_receipts to [^;]*authenticated/);
  });

  it("no máximo 1 Comprovante válido por Agendamento; número e código únicos e com formato", () => {
    expect(sql).toContain(
      "create unique index return_receipts_one_valid_per_appointment on public.return_receipts (appointment_id) where status = 'valid'",
    );
    expect(sql).toContain("receipt_number text not null unique");
    expect(sql).toContain("verification_code text not null unique");
    expect(sql).toContain("constraint return_receipts_year_seq_unique unique (receipt_year, receipt_seq)");
    expect(sql).toContain("check (receipt_number ~ '^arisba-[0-9]{4}-[0-9]{6,}$')");
    // Comprovante nunca some com o Agendamento ou o perfil.
    expect(sql).toContain("appointment_id uuid not null references public.appointments (id) on delete restrict");
    expect(sql).toContain("user_id uuid not null references public.profiles (id) on delete restrict");
  });

  it("check_in_appointment: só staff, trava o Agendamento, conflito sem gravar, número serializado e não sobrescreve a previsão", () => {
    const definition = functionDefinition("check_in_appointment");
    expect(definition).toContain("security definer");
    expect(definition).toContain("set search_path = public");
    expect(definition).toMatch(/if v_staff_id is null or not public\.is_arisba_staff\(\) then raise exception '[^']+' using errcode = '42501'/);
    expect(definition).toContain("from public.appointments where id = p_appointment_id for update");
    expect(definition).toContain("'reason', 'already_checked_in', 'checked_in_by_name', v_prev_name, 'checked_in_at', v_appointment.checked_in_at");
    expect(definition).toContain("v_items := public.validate_receipt_items(p_items)");
    expect(definition).toContain("perform pg_advisory_xact_lock(hashtext('public.return_receipts.receipt_number'))");
    expect(definition).toContain("extract(year from (now() at time zone 'america/bahia'))");
    expect(definition).toContain("public.generate_verification_code()");
    const update = /update public\.appointments set (.*?) where id = v_appointment\.id/.exec(definition)?.[1] ?? "";
    expect(update).toContain("status = 'checked_in'");
    expect(update).not.toMatch(/vol_/);
  });

  it("undo_check_in: só staff, cancela o válido com quem/quando (sem apagar) e volta o Agendamento", () => {
    const definition = functionDefinition("undo_check_in");
    expect(definition).toContain("security definer");
    expect(definition).toMatch(/if v_staff_id is null or not public\.is_arisba_staff\(\) then raise exception '[^']+' using errcode = '42501'/);
    expect(definition).toContain("'reason', 'not_checked_in'");
    expect(definition).toContain("set status = 'cancelled', cancelled_at = now(), cancelled_by = v_staff_id");
    expect(definition).toContain("where appointment_id = v_appointment.id and status = 'valid'");
    expect(definition).not.toMatch(/delete from public\.return_receipts/);
    expect(definition).toContain("set status = 'scheduled', checked_in_at = null, checked_in_by = null");
  });

  it("RPCs para authenticated (checam staff por dentro); funções internas sem EXECUTE para a API", () => {
    expect(sql).toMatch(/grant execute on function public\.check_in_appointment\(uuid, jsonb, text, text, text\) to authenticated, service_role;/);
    expect(sql).toMatch(/grant execute on function public\.undo_check_in\(uuid\) to authenticated, service_role;/);
    for (const internal of ["generate_verification_code()", "validate_receipt_items(jsonb)"]) {
      expect(sql).toContain(`revoke execute on function public.${internal} from public, anon, authenticated;`);
      expect(sql).not.toMatch(new RegExp(`grant execute on function public\\.${internal.replace(/[()]/g, "\\$&")}`));
    }
  });

  it("Código de Verificação: 130 bits de sha256 sobre uuid v4, base32 Crockford, sem relação com o número", () => {
    const definition = functionDefinition("generate_verification_code");
    expect(definition).toContain("alphabet constant text := '0123456789abcdefghjkmnpqrstvwxyz'");
    expect(definition).toContain("sha256(decode( replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''), 'hex'))");
    expect(definition).toContain("for i in 0..25 loop");
    expect(definition).not.toMatch(/receipt|seq|year/);
  });

  it("validação das linhas espelha o domínio (materiais, volumes, kg com 2 casas, sem duplicadas)", () => {
    const definition = functionDefinition("validate_receipt_items");
    expect(definition).toContain("material not in ('pead', 'coex', 'metal', 'tampas')");
    expect(definition).toContain("volume not in ('0.3', '0.5', '1', '5', '6', '10', '20', '30', '50')");
    expect(definition).toContain("material not in ('pead', 'coex', 'metal')");
    expect(definition).toContain("material not in ('plastico_flexivel', 'papelao', 'tratamento_sementes')");
    expect(definition).toContain("kg <= 0 or kg > 99999.99 or kg <> round(kg, 2)");
    expect(definition).toContain("if key = any(seen) then");
    expect(definition).toContain("jsonb_array_length(p_items) > 60");
  });

  it("versão final da validação aceita kg em todos os grupos, nunca unidades e kg na mesma linha", () => {
    const definition = functionDefinition("validate_receipt_items");
    expect(definition).toContain("by_weight := item ? 'kg'");
    expect(definition).toMatch(/if by_weight and item \? 'quantity' then raise exception '[^']+' using errcode = '22023'/);
    expect(definition).toContain("key := grp || '|' || material || '|' || case when by_weight then 'kg' else coalesce(volume, 'un') end");
    // Não laváveis continuam só em kg.
    expect(definition).toMatch(/if not by_weight then raise exception 'informe o peso em kg\.'/);
    expect(sql).toContain("revoke execute on function public.validate_receipt_items(jsonb) from public, anon, authenticated;");
  });

  it("Unidade Fixa copiada no Comprovante bate com src/lib/agenda/fixed-unit.ts", async () => {
    const { FIXED_UNIT } = await import("./agenda/fixed-unit");
    const definition = functionDefinition("check_in_appointment");
    for (const value of [FIXED_UNIT.name, FIXED_UNIT.municipality ?? "", FIXED_UNIT.address ?? ""]) {
      expect(definition).toContain(`'${value.toLowerCase()}'`);
    }
  });
});

describe("migrations: assinaturas no Comprovante (ticket 08)", () => {
  const SIGNATURE_RE =
    "^m[0-9]{1,3} [0-9]{1,3}( l[0-9]{1,3} [0-9]{1,3})*( m[0-9]{1,3} [0-9]{1,3}( l[0-9]{1,3} [0-9]{1,3})*)*$";

  it("colunas de assinatura com formato de traço SVG e tamanho máximo", () => {
    expect(sql).toContain("alter table public.return_receipts add column received_signature text, add column delivered_signature text");
    for (const column of ["received_signature", "delivered_signature"]) {
      expect(sql).toContain(
        `check (${column} is null or (char_length(${column}) <= 20000 and ${column} ~ '${SIGNATURE_RE}'))`,
      );
    }
  });

  it("RPC de Check-in na versão final exige as duas assinaturas e grava na mesma transação", () => {
    expect(sql).toContain("drop function if exists public.check_in_appointment(uuid, jsonb, text, text, text);");
    const definition = functionDefinition("check_in_appointment");
    expect(definition).toContain("security definer");
    expect(definition).toMatch(/if v_staff_id is null or not public\.is_arisba_staff\(\) then raise exception '[^']+' using errcode = '42501'/);
    expect(definition).toContain("if not public.is_valid_signature(p_received_signature) then");
    expect(definition).toContain("if not public.is_valid_signature(p_delivered_signature) then");
    expect(definition).toMatch(/insert into public\.return_receipts \([^)]*received_signature, delivered_signature/);
    expect(sql).toMatch(
      /grant execute on function public\.check_in_appointment\(uuid, jsonb, text, text, text, text, text\) to authenticated, service_role;/,
    );
    expect(sql).toMatch(
      /revoke execute on function public\.check_in_appointment\(uuid, jsonb, text, text, text, text, text\) from public, anon;/,
    );
  });

  it("validação da assinatura é interna (sem EXECUTE para a API) e usa o mesmo formato", () => {
    const definition = functionDefinition("is_valid_signature");
    expect(definition).not.toContain("security definer");
    expect(definition).toContain(`p_path !~ '${SIGNATURE_RE}'`);
    expect(definition).toContain("char_length(p_path) > 20000");
    // Mesmas regras do domínio: dentro do quadro 600×200 e sem toque acidental (extensão >= 20).
    expect(definition).toContain("if v_x > 600 or v_y > 200 then return false;");
    expect(definition).toContain("return greatest(v_max_x - v_min_x, v_max_y - v_min_y) >= 20;");
    expect(sql).toContain("revoke execute on function public.is_valid_signature(text) from public, anon, authenticated;");
  });
});

describe("migrations: verificação pública do Comprovante (ticket 06)", () => {
  it("verify_return_receipt: SECURITY DEFINER, STABLE, search_path fixo, aberta a anon", () => {
    const definition = functionDefinition("verify_return_receipt");
    expect(definition).toContain("security definer");
    expect(definition).toContain("stable");
    expect(definition).toContain("set search_path = public");
    expect(sql).toContain("revoke execute on function public.verify_return_receipt(text) from public;");
    expect(sql).toContain("grant execute on function public.verify_return_receipt(text) to anon, authenticated, service_role;");
  });

  it("devolve só o permitido (nunca CPF/CNPJ, telefone, nome completo, Portador, assinaturas, código)", () => {
    const definition = functionDefinition("verify_return_receipt");
    const built = /jsonb_build_object\( 'found', true, (.*?)\) into v_result/.exec(definition)?.[1] ?? "";
    expect(built).toContain("'status', r.status");
    expect(built).toContain("'receipt_number', r.receipt_number");
    expect(built).toContain("'issued_at', r.issued_at");
    expect(built).toContain("'location_name', r.location_name");
    expect(built).toContain("'items', r.items");
    expect(built).toContain("'producer_initials', public.name_initials(r.producer_name)");
    expect(built).toContain("'producer_municipality', r.producer_municipality");
    for (const forbidden of ["cpf", "phone", "carrier", "signature", "'producer_name'", "verification_code", "user_id", "notes", "issued_by"]) {
      expect(built, forbidden).not.toContain(forbidden);
    }
  });

  it("código inexistente responde no mesmo formato, sem pistas; aceita código digitado com variações", () => {
    const definition = functionDefinition("verify_return_receipt");
    expect(definition).toContain("return jsonb_build_object('found', false);");
    expect(definition).toContain("translate(upper(coalesce(p_code, '')), 'oil', '011')");
  });

  it("name_initials é interna (sem EXECUTE para a API)", () => {
    expect(sql).toContain("revoke execute on function public.name_initials(text) from public, anon, authenticated;");
  });
});

describe("migrations: Storage", () => {
  it.each([
    ["receipts", 10485760],
    ["nfe-photos", 5242880],
  ] as const)("bucket %s é privado com limite de %i bytes", (bucket, limit) => {
    expect(sql).toContain(`('${bucket}', '${bucket}', false, ${limit},`);
  });

  it("nenhum bucket é criado como público", () => {
    expect(sql).not.toMatch(/insert into storage\.buckets[^;]*, true,/);
  });

  it("policies de storage.objects isolam pela pasta do usuário nos 4 comandos", () => {
    const storagePolicies = policies.filter((p) => p.table === "storage.objects");
    expect(storagePolicies.map((p) => p.command).sort()).toEqual(["delete", "insert", "select", "update"]);

    const declarations = allMatches(/create policy \w+ on storage\.objects (.*?);/g).map((m) => m[1] ?? "");
    for (const declaration of declarations) {
      expect(declaration).toContain("(storage.foldername(name))[1] = (select auth.uid())::text");
      expect(declaration).toContain("bucket_id in ('receipts', 'nfe-photos')");
    }
  });
});
