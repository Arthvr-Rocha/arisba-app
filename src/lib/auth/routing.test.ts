import { describe, expect, it } from "vitest";
import type { UserRole } from "@/domain/types";
import { homePathFor, isProfileComplete, resolveAuthRedirect, sanitizeNextPath } from "./routing";

describe("sanitizeNextPath", () => {
  it.each([
    ["/inicio", "/inicio"],
    ["/admin/ris", "/admin/ris"],
    ["/inicio?aba=prazos&x=1", "/inicio?aba=prazos&x=1"],
    ["/inicio#topo", "/inicio#topo"],
    ["  /inicio  ", "/inicio"],
    ["/", "/"],
  ])("aceita caminho interno %j", (input, expected) => {
    expect(sanitizeNextPath(input)).toBe(expected);
  });

  it.each([
    ["//evil.com"],
    ["//evil.com/inicio"],
    ["https://evil.com"],
    ["http://evil.com/inicio"],
    ["javascript:alert(1)"],
    ["/\\evil.com"],
    ["\\\\evil.com"],
    ["/inicio\\..\\admin"],
    ["/\t/evil.com"],
    ["/\n/evil.com"],
    ["inicio"],
    [""],
    ["   "],
  ])("rejeita %j", (input) => {
    expect(sanitizeNextPath(input)).toBe("/");
  });

  it("null/undefined caem no fallback", () => {
    expect(sanitizeNextPath(null)).toBe("/");
    expect(sanitizeNextPath(undefined)).toBe("/");
  });
});

describe("isProfileComplete", () => {
  it.each([
    [null, false],
    [{ name: "", municipality: "" }, false],
    [{ name: "Maria", municipality: "" }, false],
    [{ name: " M ", municipality: "Ilhéus" }, false],
    [{ name: "Maria", municipality: " I " }, false],
    [{ name: "Jo", municipality: "Una" }, true],
    [{ name: "Maria Souza", municipality: "Ilhéus" }, true],
  ])("%j → %s", (profile, expected) => {
    expect(isProfileComplete(profile)).toBe(expected);
  });
});

describe("homePathFor", () => {
  it("Gestor e Operador → /admin; produtor → /inicio ou /onboarding", () => {
    expect(homePathFor("arisba_admin", false)).toBe("/admin");
    expect(homePathFor("arisba_operator", false)).toBe("/admin");
    expect(homePathFor("arisba_operator", true)).toBe("/admin");
    expect(homePathFor("producer", true)).toBe("/inicio");
    expect(homePathFor("producer", false)).toBe("/onboarding");
    expect(homePathFor(null, true)).toBe("/inicio");
  });
});

describe("resolveAuthRedirect", () => {
  type Actor = "anon" | "producer_incomplete" | "producer_complete" | "admin" | "operator";
  const actors: Record<Actor, { isAuthenticated: boolean; role: UserRole | null; profileComplete: boolean }> = {
    anon: { isAuthenticated: false, role: null, profileComplete: false },
    producer_incomplete: { isAuthenticated: true, role: "producer", profileComplete: false },
    producer_complete: { isAuthenticated: true, role: "producer", profileComplete: true },
    admin: { isAuthenticated: true, role: "arisba_admin", profileComplete: false },
    operator: { isAuthenticated: true, role: "arisba_operator", profileComplete: false },
  };

  // Matriz completa: [rota, anon, producer incompleto, producer completo, Gestor, Operador]
  type Row = [string, string | null, string | null, string | null, string | null, string | null];
  const matrix: Row[] = [
    ["/", "/login?next=%2F", "/onboarding", "/inicio", "/admin", "/admin"],
    ["/login", null, "/onboarding", "/inicio", "/admin", "/admin"],
    ["/auth/callback", null, null, null, null, null],
    ["/auth/signout", null, null, null, null, null],
    ["/guia", null, null, null, null, null],
    ["/offline", null, null, null, null, null],
    ["/onboarding", "/login?next=%2Fonboarding", null, "/inicio", "/admin", "/admin"],
    ["/inicio", "/login?next=%2Finicio", "/onboarding", null, "/admin", "/admin"],
    ["/prazos", "/login?next=%2Fprazos", "/onboarding", null, "/admin", "/admin"],
    ["/agenda", "/login?next=%2Fagenda", "/onboarding", null, "/admin", "/admin"],
    ["/comprovantes", "/login?next=%2Fcomprovantes", "/onboarding", null, "/admin", "/admin"],
    ["/perfil", "/login?next=%2Fperfil", "/onboarding", null, "/admin", "/admin"],
    ["/admin", "/login?next=%2Fadmin", "/onboarding", "/inicio", null, null],
    ["/admin/ris", "/login?next=%2Fadmin%2Fris", "/onboarding", "/inicio", null, null],
    ["/guia/extra", "/login?next=%2Fguia%2Fextra", "/onboarding", null, "/admin", "/admin"],
    // Verificação pública do Comprovante: aberta a todos, sem login e sem redirecionar.
    ["/verificar/ABCDE-FGHJK-MNPQR-STVWX-YZ0123", null, null, null, null, null],
    ["/verificar", null, null, null, null, null],
    ["/verificarx", "/login?next=%2Fverificarx", "/onboarding", null, "/admin", "/admin"],
    ["/administrativo", "/login?next=%2Fadministrativo", "/onboarding", null, "/admin", "/admin"],
  ];

  const actorOrder: Actor[] = ["anon", "producer_incomplete", "producer_complete", "admin", "operator"];
  const cases = matrix.flatMap(([pathname, ...expected]) =>
    actorOrder.map((actor, i) => [pathname, actor, expected[i] ?? null] as const),
  );

  it.each(cases)("%s · %s → %s", (pathname, actor, expected) => {
    expect(resolveAuthRedirect({ pathname, ...actors[actor] })).toBe(expected);
  });

  it("autenticado sem perfil carregado é tratado como produtor incompleto", () => {
    expect(resolveAuthRedirect({ pathname: "/inicio", isAuthenticated: true })).toBe("/onboarding");
    expect(resolveAuthRedirect({ pathname: "/admin", isAuthenticated: true, role: null })).toBe("/onboarding");
  });

  it("nunca redireciona para a própria rota (sem loop)", () => {
    for (const [pathname, actor, expected] of cases) {
      expect(expected, `${actor} em ${pathname}`).not.toBe(pathname);
      if (expected !== null && !expected.startsWith("/login")) {
        expect(resolveAuthRedirect({ pathname: expected, ...actors[actor] })).toBeNull();
      }
    }
  });
});
