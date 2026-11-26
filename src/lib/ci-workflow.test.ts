import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Trava do CI: o workflow do GitHub Actions precisa rodar as 4 verificações
 * do protocolo (CLAUDE.md §7 / handoff §1) e o build **sem** `.env.local` e
 * sem segredos — o mesmo que o executor roda à mão a cada diff.
 */
const WORKFLOW = ".github/workflows/ci.yml";

describe("workflow de CI", () => {
  const exists = existsSync(WORKFLOW);
  // Sem as linhas de comentário: só o que o GitHub Actions executa conta.
  const yaml = exists
    ? readFileSync(WORKFLOW, "utf8")
        .split(/\r?\n/)
        .filter((line) => !line.trimStart().startsWith("#"))
        .join("\n")
    : "";

  it("existe", () => {
    expect(exists).toBe(true);
  });

  it("roda em push e pull request para main", () => {
    expect(yaml).toMatch(/^on:/m);
    expect(yaml).toMatch(/push:/);
    expect(yaml).toMatch(/pull_request:/);
    expect(yaml).toMatch(/branches:\s*\[\s*main\s*\]/);
  });

  it("instala com npm ci (lockfile) e roda as 4 verificações na ordem", () => {
    const steps = ["npm ci", "npm run typecheck", "npm run lint", "npm test", "npm run build"];
    const positions = steps.map((step) => yaml.indexOf(`run: ${step}`));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  it("não usa segredos nem cria .env: o build tem de passar sem configuração", () => {
    expect(yaml).not.toMatch(/secrets\./);
    expect(yaml).not.toMatch(/\.env/);
  });

  it("permissão mínima (só leitura do repositório)", () => {
    expect(yaml).toMatch(/permissions:\s*\n\s+contents:\s*read/);
  });
});
