import { isArisbaStaff } from "@/domain/roles";
import type { UserRole } from "@/domain/types";

/**
 * Regras puras de roteamento/autorização (sem Next.js nem Supabase),
 * compartilhadas pelo proxy e pelas páginas protegidas.
 */

const FALLBACK_PATH = "/";
const INTERNAL_ORIGIN = "http://internal.invalid";

/** Páginas estáticas abertas a todos (com ou sem sessão), inclusive offline. */
const OPEN_STATIC_PATHS = new Set(["/guia", "/offline"]);

/**
 * Rotas acessíveis sem sessão: /login, /auth/* (callback e signout), as
 * páginas estáticas offline (/guia, /offline) e a verificação pública do
 * Comprovante (/verificar/<código>), que o fiscal abre pelo QR.
 */
function isPublicPath(pathname: string): boolean {
  return (
    pathname === "/login" ||
    pathname === "/auth" ||
    pathname.startsWith("/auth/") ||
    pathname === "/verificar" ||
    pathname.startsWith("/verificar/") ||
    OPEN_STATIC_PATHS.has(pathname)
  );
}

function isAdminPath(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

/**
 * Aceita só caminhos internos relativos ("/inicio?x=1"). Rejeita open redirects
 * (`//evil.com`, `https://...`, `/\evil.com`, caracteres de controle) com fallback "/".
 */
export function sanitizeNextPath(rawNext: string | null | undefined): string {
  if (!rawNext) return FALLBACK_PATH;
  const value = rawNext.trim();
  if (
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\") ||
    /[\u0000-\u001f\u007f]/.test(value)
  ) {
    return FALLBACK_PATH;
  }
  try {
    const url = new URL(value, INTERNAL_ORIGIN);
    if (url.origin !== INTERNAL_ORIGIN) return FALLBACK_PATH;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return FALLBACK_PATH;
  }
}

export function isProfileComplete(profile: { name: string; municipality: string } | null | undefined): boolean {
  if (!profile) return false;
  return profile.name.trim().length >= 2 && profile.municipality.trim().length >= 2;
}

/** Página inicial de cada perfil. Sem role conhecido, trata como produtor. */
export function homePathFor(role: UserRole | null | undefined, profileComplete: boolean): string {
  if (isArisbaStaff(role)) return "/admin";
  return profileComplete ? "/inicio" : "/onboarding";
}

export interface AuthRedirectInput {
  pathname: string;
  isAuthenticated: boolean;
  role?: UserRole | null;
  profileComplete?: boolean;
}

/**
 * Destino de redirecionamento para a rota pedida, ou `null` para seguir.
 * Fail-closed: toda rota não pública exige sessão.
 */
export function resolveAuthRedirect({
  pathname,
  isAuthenticated,
  role = null,
  profileComplete = false,
}: AuthRedirectInput): string | null {
  const home = homePathFor(role, profileComplete);

  if (!isAuthenticated) {
    if (isPublicPath(pathname)) return null;
    return `/login?next=${encodeURIComponent(pathname)}`;
  }

  if (pathname === "/" || pathname === "/login") return home;
  if (isPublicPath(pathname)) return null;

  if (isArisbaStaff(role)) {
    // Gestor e Operador ARISBA ficam no painel; rotas do produtor (inclui /onboarding) levam a /admin.
    return isAdminPath(pathname) ? null : home;
  }

  // Produtor (ou perfil sem role carregado)
  if (isAdminPath(pathname)) return home;
  if (pathname === "/onboarding") return profileComplete ? home : null;
  return profileComplete ? null : "/onboarding";
}
