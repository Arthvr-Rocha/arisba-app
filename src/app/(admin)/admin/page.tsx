import type { Metadata } from "next";
import { BrandLogo } from "@/components/brand-logo";
import { SignOutButton } from "@/components/sign-out-button";
import { STAFF_ROLE_LABEL, isArisbaStaff } from "@/domain/roles";
import { requireRouteAccess } from "@/lib/auth/guard";
import { AdminDashboard } from "./admin-dashboard";

export const metadata: Metadata = { title: "Painel ARISBA" };

export default async function AdminPage() {
  const { email, profile } = await requireRouteAccess("/admin");
  // requireRouteAccess só deixa staff chegar aqui; sem papel reconhecido, cai no menor privilégio.
  const role = profile && isArisbaStaff(profile.role) ? profile.role : "arisba_operator";
  const operator = profile?.name.trim() || email || "Equipe ARISBA";

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:py-8">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-neutral-200 pb-4">
        <div className="flex flex-col gap-1">
          <BrandLogo size="sm" eager className="mb-1" />
          <h1 className="text-3xl font-bold text-neutral-950">Painel ARISBA</h1>
          <p className="text-base text-neutral-800">
            {STAFF_ROLE_LABEL[role]}: <span className="font-semibold">{operator}</span>
            {email && operator !== email ? ` · ${email}` : null}
          </p>
        </div>
        <SignOutButton />
      </header>
      <AdminDashboard role={role} staffName={profile?.name.trim() || "Equipe ARISBA"} />
    </main>
  );
}
