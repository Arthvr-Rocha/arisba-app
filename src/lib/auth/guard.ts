import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadSessionContext, type SessionContext } from "@/lib/supabase/session";
import { isProfileComplete, resolveAuthRedirect } from "./routing";

/**
 * Segunda camada de proteção (além do proxy), usada nas páginas protegidas.
 * Aplica a mesma `resolveAuthRedirect` e devolve o contexto quando o acesso é permitido.
 */
export async function requireRouteAccess(pathname: string): Promise<SessionContext> {
  const supabase = await createSupabaseServerClient();
  const context = await loadSessionContext(supabase);
  const target = resolveAuthRedirect({
    pathname,
    isAuthenticated: context.userId !== null,
    role: context.profile?.role ?? null,
    profileComplete: isProfileComplete(context.profile),
  });
  if (target !== null) redirect(target);
  return context;
}
