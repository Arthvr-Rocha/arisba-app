import type { Metadata } from "next";
import { BrandLogo } from "@/components/brand-logo";
import { ProducerBottomNav } from "@/components/producer-bottom-nav";
import { GuideContent } from "./guide-content";

export const metadata: Metadata = { title: "Guia de Preparo · ARISBA Campo Limpo" };

/** Rota estática: sem sessão, banco ou rede. O Service Worker guarda para uso offline. */
export default function GuiaPage() {
  return (
    <>
      <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 pb-32 pt-8">
        <header className="flex flex-col gap-2">
          <BrandLogo size="sm" eager className="mb-2" />
          <p className="text-sm font-semibold uppercase tracking-wide text-green-800">Funciona sem internet</p>
          <h1 className="text-3xl font-bold text-neutral-950">Guia de Preparo das Embalagens</h1>
          <p className="text-lg text-neutral-900">
            Siga os passos antes de levar as embalagens vazias para a ARISBA. Marque cada passo concluído.
          </p>
        </header>
        <GuideContent />
      </main>
      <ProducerBottomNav />
    </>
  );
}
