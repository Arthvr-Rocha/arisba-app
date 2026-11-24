import { NextResponse, type NextRequest } from "next/server";
import { sanitizeNextPath } from "@/lib/auth/routing";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Retorno do Magic Link / confirmação de e-mail (fluxo PKCE). */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const next = sanitizeNextPath(searchParams.get("next"));
  const failure = NextResponse.redirect(new URL("/login?error=auth_callback", request.url));

  if (!code) return failure;

  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return failure;
  } catch {
    return failure;
  }

  return NextResponse.redirect(new URL(next, request.url));
}
