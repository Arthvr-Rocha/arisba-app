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
  it("existem as migrations (D03, GRANTs, D09, papel Operador, CPF/CNPJ) em ordem", () => {
    expect(migrationFiles).toEqual([
      "202611240001_initial_schema.sql",
      "202611240002_rls_and_storage.sql",
      "202611250001_explicit_grants.sql",
      "202611250002_upsert_push_subscription.sql",
      "202611270001_add_arisba_operator_role.sql",
      "202611270002_arisba_staff_policies.sql",
      "202611270003_profile_cpf_cnpj.sql",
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
  it("cria exatamente as 7 tabelas públicas tipadas em database.types.ts", () => {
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
    expect(definition).toContain("new.checked_in_by := (select auth.uid())");
    expect(definition).toContain("o produtor só pode cancelar um agendamento ainda agendado.");
  });

  it("guard_appointment_update: só o Gestor cancela ou mexe em Agendamento cancelado (Operador toma 42501)", () => {
    const definition = functionDefinition("guard_appointment_update");
    expect(definition).toMatch(
      /if \(old\.status = 'cancelled' or new\.status = 'cancelled'\) and not public\.is_arisba_admin\(\) then raise exception '[^']+' using errcode = '42501'/,
    );
    // A trava vem dentro do ramo de staff, antes do carimbo de Check-in.
    const staffBranch = definition.indexOf("if public.is_arisba_staff() then");
    const cancelLock = definition.indexOf("and not public.is_arisba_admin()");
    const stamp = definition.indexOf("if new.status = 'checked_in' then");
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

  it("encontra as 4 funções SECURITY DEFINER (lista fechada, com e sem parâmetros)", () => {
    expect(securityDefinerFunctions.map((f) => f.name).sort()).toEqual([
      "handle_new_user",
      "is_arisba_admin",
      "is_arisba_staff",
      "upsert_push_subscription",
    ]);
  });

  it("toda função SECURITY DEFINER fixa o search_path", () => {
    for (const fn of securityDefinerFunctions) {
      expect(fn.header, `${fn.name} sem search_path`).toContain("set search_path = public");
    }
  });

  it("toda função SECURITY DEFINER revoga EXECUTE de public e anon", () => {
    for (const fn of securityDefinerFunctions) {
      const revoke = new RegExp(`revoke execute on function public\\.${fn.name}\\([^)]*\\) from ([^;]*);`).exec(sql);
      expect(revoke, `${fn.name} sem revoke execute`).not.toBeNull();
      const roles = (revoke?.[1] ?? "").split(",").map((role) => role.trim());
      expect(roles).toContain("public");
      expect(roles).toContain("anon");
    }
  });

  it("nenhuma função SECURITY DEFINER concede EXECUTE para anon/public", () => {
    for (const m of allMatches(/grant execute on function public\.(\w+)\([^)]*\) to ([^;]*);/g)) {
      const roles = (m[2] ?? "").split(",").map((role) => role.trim());
      expect(roles, `${m[1]} concedida a anon/public`).not.toContain("anon");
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
