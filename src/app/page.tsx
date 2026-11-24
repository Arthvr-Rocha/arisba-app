import { redirect } from "next/navigation";
import { requireRouteAccess } from "@/lib/auth/guard";

/**
 * Fallback caso o proxy seja ignorado: `requireRouteAccess("/")` sempre
 * redireciona (login, onboarding, início ou painel conforme a sessão).
 */
export default async function RootPage() {
  await requireRouteAccess("/");
  redirect("/login");
}
