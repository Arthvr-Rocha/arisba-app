import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Trava contra vazamento: o `.env.example` é rastreado pelo git, então só
 * pode documentar NOMES de variáveis. Valores reais ficam no `.env.local`
 * (ignorado) e nos segredos da Edge Function.
 */
const ENV_EXAMPLE_PATH = fileURLToPath(new URL("../../.env.example", import.meta.url));

/** Nomes que sempre carregam segredo, chave ou endereço do projeto: valor tem de ser vazio. */
const SENSITIVE_NAME = /(_KEY|_SECRET|_URL|_TOKEN|_PASSWORD)$/;

/** Únicos valores preenchidos aceitos (placeholders explícitos, sem dado real). */
const ALLOWED_PLACEHOLDERS: Readonly<Record<string, string>> = {
  VAPID_SUBJECT: "mailto:contato@example.com",
};

/** Variáveis que o exemplo precisa continuar documentando. */
const DOCUMENTED_NAMES = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "NEXT_PUBLIC_VAPID_PUBLIC_KEY",
  "VAPID_PUBLIC_KEY",
  "VAPID_PRIVATE_KEY",
  "VAPID_SUBJECT",
  "CRON_SECRET",
];

/**
 * Trecho com cara de chave: base64url longo misturando minúsculas com
 * maiúsculas/dígitos. Exclui NOMES_DE_VARIAVEL e réguas `-----` de comentário.
 */
function keyLikeTokens(line: string): string[] {
  return (line.match(/[A-Za-z0-9_-]{32,}/g) ?? []).filter((token) => /[a-z]/.test(token) && /[A-Z0-9]/.test(token));
}

/** Retorna os problemas encontrados no conteúdo de um `.env.example` (lista vazia = seguro). */
function findEnvExampleProblems(content: string): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();

  content.split(/\r?\n/).forEach((rawLine, index) => {
    const lineNumber = index + 1;
    const line = rawLine.trim();

    if (keyLikeTokens(line).length > 0) problems.push(`linha ${lineNumber}: trecho com cara de chave`);
    if (line === "" || line.startsWith("#")) return;

    const match = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line);
    if (!match) {
      problems.push(`linha ${lineNumber}: não é NOME=valor nem comentário`);
      return;
    }
    const name = match[1] ?? "";
    const value = (match[2] ?? "").trim();

    if (seen.has(name)) problems.push(`linha ${lineNumber}: ${name} duplicada`);
    seen.add(name);

    if (value === "") return;
    if (SENSITIVE_NAME.test(name)) {
      problems.push(`linha ${lineNumber}: ${name} preenchida`);
    } else if (ALLOWED_PLACEHOLDERS[name] !== value) {
      problems.push(`linha ${lineNumber}: ${name} com valor que não é placeholder`);
    }
  });

  for (const name of DOCUMENTED_NAMES) {
    if (!seen.has(name)) problems.push(`${name} não documentada`);
  }
  return problems;
}

describe(".env.example", () => {
  it("só documenta nomes: nenhum segredo, chave ou URL preenchida", () => {
    expect(findEnvExampleProblems(readFileSync(ENV_EXAMPLE_PATH, "utf8"))).toEqual([]);
  });
});

describe("findEnvExampleProblems", () => {
  const base = DOCUMENTED_NAMES.map((name) => `${name}=${ALLOWED_PLACEHOLDERS[name] ?? ""}`).join("\n");
  // Valor fictício com formato de chave VAPID (43 caracteres base64url) — não é chave real.
  const fakeKey = "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_AbCdE";

  it("aceita o modelo vazio com o placeholder do VAPID_SUBJECT", () => {
    expect(findEnvExampleProblems(base)).toEqual([]);
  });

  it.each(["VAPID_PRIVATE_KEY", "CRON_SECRET", "NEXT_PUBLIC_SUPABASE_URL", "GITHUB_TOKEN"])("acusa %s preenchida", (name) => {
    const problems = findEnvExampleProblems(`${base}\n${name}=abc`);
    expect(problems.some((problem) => problem.includes(name))).toBe(true);
  });

  it("acusa variável duplicada (saída do gerador colada por cima)", () => {
    expect(findEnvExampleProblems(`${base}\nCRON_SECRET=`)).toContain("linha 9: CRON_SECRET duplicada");
  });

  it("acusa placeholder trocado por dado real", () => {
    const content = base.replace("mailto:contato@example.com", "mailto:alguem@empresa.com.br");
    expect(findEnvExampleProblems(content)).toContain("linha 7: VAPID_SUBJECT com valor que não é placeholder");
  });

  it("acusa chave colada em comentário ou em linha solta", () => {
    expect(findEnvExampleProblems(`${base}\n# antiga: ${fakeKey}`)).toEqual(["linha 9: trecho com cara de chave"]);
    expect(findEnvExampleProblems(`${base}\n${fakeKey}`)).toEqual([
      "linha 9: trecho com cara de chave",
      "linha 9: não é NOME=valor nem comentário",
    ]);
  });

  it("acusa variável documentada que sumiu", () => {
    const content = base.replace("CRON_SECRET=", "");
    expect(findEnvExampleProblems(content)).toContain("CRON_SECRET não documentada");
  });
});
