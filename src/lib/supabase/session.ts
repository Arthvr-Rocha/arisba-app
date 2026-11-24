import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import type { Database, Tables } from "@/lib/database.types";
import type { SupabaseEnv } from "./env";

export type SessionProfile = Pick<Tables<"profiles">, "role" | "name" | "municipality">;

export interface SessionContext {
  userId: string | null;
  email: string | null;
  profile: SessionProfile | null;
}

/** Identifica o usuário (JWT verificado via getClaims) e busca role/nome/município. */
export async function loadSessionContext(supabase: SupabaseClient<Database>): Promise<SessionContext> {
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const userId = typeof claims?.sub === "string" ? claims.sub : null;
  if (!userId) return { userId: null, email: null, profile: null };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, name, municipality")
    .eq("id", userId)
    .maybeSingle();

  return {
    userId,
    email: typeof claims?.email === "string" ? claims.email : null,
    profile: profile ?? null,
  };
}

/**
 * Renova os cookies de sessão no proxy e devolve o contexto do usuário.
 * `response` carrega os cookies/headers atualizados e deve ser devolvida
 * (ou copiada para um redirect) pelo proxy.
 */
export async function updateSession(
  request: NextRequest,
  env: SupabaseEnv,
): Promise<{ response: NextResponse; context: SessionContext }> {
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(env.url, env.anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
      },
    },
  });

  const context = await loadSessionContext(supabase);
  return { response, context };
}
