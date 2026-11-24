import type { Metadata } from "next";
import { ProducerBottomNav } from "@/components/producer-bottom-nav";
import { SignOutButton } from "@/components/sign-out-button";
import { requireRouteAccess } from "@/lib/auth/guard";

export const metadata: Metadata = { title: "Início · ARISBA Campo Limpo" };

export default async function InicioPage() {
  const { profile } = await requireRouteAccess("/inicio");
  const firstName = profile?.name.trim().split(/\s+/)[0] ?? "";

  return (
    <>
      <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 pb-32 pt-8">
        <header className="flex flex-col gap-1">
          <p className="text-sm font-semibold uppercase tracking-wide text-green-800">ARISBA · Campo Limpo</p>
          <h1 className="text-3xl font-bold text-neutral-950">Olá, {firstName}!</h1>
          <p className="text-base text-neutral-800">Município: {profile?.municipality}</p>
        </header>

        <p className="w-fit rounded-full border-2 border-amber-700 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-950">
          Em construção: prazos, calendário e comprovantes chegam nas próximas versões.
        </p>

        <SignOutButton />
      </main>
      <ProducerBottomNav />
    </>
  );
}
