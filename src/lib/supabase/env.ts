import { z } from "zod";

/**
 * Variáveis públicas do Supabase. As referências a `process.env.NEXT_PUBLIC_*`
 * precisam ser literais para o Next.js embuti-las no bundle do cliente.
 * Nunca leia SUPABASE_SERVICE_ROLE_KEY aqui: este módulo vai para o navegador.
 */
const supabaseEnvSchema = z.object({
  url: z.url({ protocol: /^https?$/ }),
  anonKey: z.string().trim().min(20),
});

export type SupabaseEnv = z.infer<typeof supabaseEnvSchema>;

export class SupabaseConfigError extends Error {
  constructor() {
    super(
      "Configuração do Supabase ausente ou inválida: defina NEXT_PUBLIC_SUPABASE_URL e " +
        "NEXT_PUBLIC_SUPABASE_ANON_KEY em .env.local (veja .env.example).",
    );
    this.name = "SupabaseConfigError";
  }
}

/** Lê e valida as variáveis; retorna `null` quando ausentes/ inválidas (não lança). */
export function readSupabaseEnv(): SupabaseEnv | null {
  const parsed = supabaseEnvSchema.safeParse({
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });
  return parsed.success ? parsed.data : null;
}

/** Igual a `readSupabaseEnv`, mas lança `SupabaseConfigError` com mensagem clara. */
export function getSupabaseEnv(): SupabaseEnv {
  const env = readSupabaseEnv();
  if (!env) throw new SupabaseConfigError();
  return env;
}
