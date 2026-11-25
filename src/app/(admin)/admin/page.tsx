import type { Metadata } from "next";
import { BrandLogo } from "@/components/brand-logo";
import { SignOutButton } from "@/components/sign-out-button";
import { requireRouteAccess } from "@/lib/auth/guard";

export const metadata: Metadata = { title: "Painel ARISBA" };

export default async function AdminPage() {
  const { email, profile } = await requireRouteAccess("/admin");
  const operator = profile?.name.trim() || email || "Operador";

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-6 px-4 py-8">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-neutral-200 pb-4">
        <div className="flex flex-col gap-1">
          <BrandLogo size="sm" eager className="mb-1" />
          <h1 className="text-3xl font-bold text-neutral-950">Painel ARISBA</h1>
          <p className="text-base text-neutral-800">
            Operador: <span className="font-semibold">{operator}</span>
            {email && operator !== email ? ` · ${email}` : null}
          </p>
        </div>
        <SignOutButton />
      </header>
      <p className="text-base text-neutral-800">
        RIs, agendamentos, check-in e exportação CSV chegam nas próximas versões.
      </p>
    </main>
  );
}
