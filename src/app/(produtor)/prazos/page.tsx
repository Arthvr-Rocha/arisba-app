import type { Metadata } from "next";
import { BrandLogo } from "@/components/brand-logo";
import { ProducerBottomNav } from "@/components/producer-bottom-nav";
import { requireRouteAccess } from "@/lib/auth/guard";
import { PrazosView } from "./prazos-view";
import { PushOptIn } from "./push-opt-in";

export const metadata: Metadata = { title: "Meus Prazos · ARISBA Campo Limpo" };

/**
 * Casca sem dados pessoais: o servidor só valida o acesso; nome, notas e
 * prazos são lidos do IndexedDB no aparelho. Por isso o Service Worker pode
 * guardar este HTML para abrir sem internet.
 */
export default async function PrazosPage() {
  await requireRouteAccess("/prazos");

  return (
    <>
      <main className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 pb-32 pt-8">
        <header className="flex flex-col gap-1">
          <BrandLogo size="sm" eager className="mb-2" />
          <p className="text-sm font-semibold uppercase tracking-wide text-green-800">Lei Federal nº 14.785, de 27 de dezembro de 2023</p>
          <h1 className="text-3xl font-bold text-neutral-950">Meus Prazos</h1>
          <p className="text-base text-neutral-900">
            Devolva as embalagens em até 1 ano da emissão da nota fiscal de compra.
          </p>
        </header>
        <PrazosView />
        <PushOptIn />
      </main>
      <ProducerBottomNav />
    </>
  );
}
