import { NextResponse, type NextRequest } from "next/server";
import { isProfileComplete, resolveAuthRedirect } from "@/lib/auth/routing";
import { readSupabaseEnv } from "@/lib/supabase/env";
import { updateSession } from "@/lib/supabase/session";

/**
 * Proxy (Next 16, antigo middleware): renova a sessão do Supabase e aplica
 * `resolveAuthRedirect`. As páginas protegidas repetem a checagem no servidor.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const env = readSupabaseEnv();

  if (!env) {
    // Sem configuração: só rotas públicas seguem (fail-closed).
    const target = resolveAuthRedirect({ pathname, isAuthenticated: false });
    if (target === null) return NextResponse.next();
    return NextResponse.redirect(new URL("/login?error=config", request.url));
  }

  const { response, context } = await updateSession(request, env);
  const target = resolveAuthRedirect({
    pathname,
    isAuthenticated: context.userId !== null,
    role: context.profile?.role ?? null,
    profileComplete: isProfileComplete(context.profile),
  });
  if (target === null) return response;

  // Preserva cookies renovados e headers anti-cache no redirect.
  const redirect = NextResponse.redirect(new URL(target, request.url));
  for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
  for (const header of ["cache-control", "expires", "pragma"]) {
    const value = response.headers.get(header);
    if (value !== null) redirect.headers.set(header, value);
  }
  return redirect;
}

export const config = {
  matcher: [
    // Fora do proxy: assets do Next, PWA (manifest, SW, ícones), imagens e as
    // páginas estáticas públicas /guia e /offline (não dependem de sessão).
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|icons/|guia$|offline$|.*\\.(?:png|jpg|jpeg|gif|svg|webp|avif|ico)$).*)",
  ],
};
