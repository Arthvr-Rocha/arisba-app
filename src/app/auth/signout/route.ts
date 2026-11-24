import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Encerra a sessão (somente POST) e volta para /login. */
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin !== null && origin !== request.nextUrl.origin) {
    return new NextResponse(null, { status: 403 });
  }

  try {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  } catch {
    // Mesmo sem rede/config, segue para o login; cookies locais são limpos pelo client.
  }

  // 303: o navegador faz GET em /login após o POST.
  return NextResponse.redirect(new URL("/login", request.url), 303);
}
