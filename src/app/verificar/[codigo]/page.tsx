import type { Metadata } from "next";
import { normalizeVerificationCode, parseVerification, type VerificationResult } from "@/lib/receipts/verification";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { VerificationView } from "./verification-view";

export const metadata: Metadata = {
  title: "Verificar comprovante · ARISBA Campo Limpo",
  // Página de conferência: não deve aparecer em buscadores.
  robots: { index: false, follow: false },
};

/**
 * Verificação pública do Comprovante de Devolução (ticket 06), aberta pelo QR.
 * Sem login: a RPC `verify_return_receipt` devolve só o permitido. Dinâmica
 * (o Service Worker não guarda esta página).
 */
export default async function VerificarPage({ params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  const code = normalizeVerificationCode(decodeURIComponent(codigo));

  let result: VerificationResult = { kind: "not_found" };
  let unavailable = false;
  try {
    // createSupabaseServerClient lê cookies() antes do env: a rota fica dinâmica e o build não exige .env.local.
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("verify_return_receipt", { p_code: code });
    if (error) unavailable = true;
    else result = parseVerification(data);
  } catch {
    unavailable = true;
  }

  return <VerificationView result={result} unavailable={unavailable} />;
}
