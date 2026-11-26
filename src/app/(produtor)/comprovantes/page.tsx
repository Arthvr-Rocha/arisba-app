import type { Metadata } from "next";
import { BrandLogo } from "@/components/brand-logo";
import { ProducerBottomNav } from "@/components/producer-bottom-nav";
import { requireRouteAccess } from "@/lib/auth/guard";
import { ComprovantesView } from "./comprovantes-view";

export const metadata: Metadata = { title: "Comprovantes · ARISBA Campo Limpo" };

/**
 * Casca sem dados pessoais (igual a /prazos e /agenda): o servidor só valida o
 * acesso; comprovantes e arquivos vêm do IndexedDB no aparelho (modo avião).
 */
export default async function ComprovantesPage() {
  await requireRouteAccess("/comprovantes");

  return (
    <>
      <main className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 pb-32 pt-8">
        <header className="flex flex-col gap-1">
          <BrandLogo size="sm" eager className="mb-2" />
          <p className="text-sm font-semibold uppercase tracking-wide text-green-800">Órgãos de fiscalização</p>
          <h1 className="text-3xl font-bold text-neutral-950">Meus Comprovantes</h1>
          <p className="text-base text-neutral-900">
            Guarde o comprovante de devolução por no mínimo 1 ano após a entrega, para apresentar, quando necessário, aos
            órgãos de fiscalização. Os salvos no aparelho abrem mesmo sem internet.
          </p>
        </header>
        <ComprovantesView />
      </main>
      <ProducerBottomNav />
    </>
  );
}
