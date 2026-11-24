import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { Database } from "@/lib/database.types";
import { getSupabaseEnv } from "./env";

/**
 * Client para Server Components, Server Actions e Route Handlers.
 * Crie um por requisição (Next 16: `cookies()` é assíncrono).
 */
export async function createSupabaseServerClient() {
  // `cookies()` antes do env: marca a rota como dinâmica, então `next build`
  // não tenta pré-renderizá-la (e não exige .env.local no build).
  const cookieStore = await cookies();
  const { url, anonKey } = getSupabaseEnv();

  return createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components não podem gravar cookies; o proxy renova a sessão.
        }
      },
    },
  });
}
