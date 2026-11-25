import type { Metadata } from "next";
import { BrandLogo } from "@/components/brand-logo";
import { ProducerBottomNav } from "@/components/producer-bottom-nav";
import { requireRouteAccess } from "@/lib/auth/guard";
import { AgendaView } from "./agenda-view";

export const metadata: Metadata = { title: "Agenda · ARISBA Campo Limpo" };

/**
 * Casca sem dados pessoais (igual a /prazos): o servidor só valida o acesso;
 * RIs e agendamentos vêm do IndexedDB no aparelho e do Supabase quando há rede.
 */
export default async function AgendaPage() {
  await requireRouteAccess("/agenda");

  return (
    <>
      <main className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 pb-32 pt-8">
        <header className="flex flex-col gap-1">
          <BrandLogo size="sm" eager className="mb-2" />
          <h1 className="text-3xl font-bold text-neutral-950">Agenda de Entregas</h1>
          <p className="text-base text-neutral-900">
            Escolha um recebimento itinerante no seu município ou a Unidade Fixa e avise quantas embalagens vai levar.
          </p>
        </header>
        <AgendaView />
      </main>
      <ProducerBottomNav />
    </>
  );
}
