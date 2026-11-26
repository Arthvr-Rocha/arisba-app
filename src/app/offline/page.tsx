import type { Metadata } from "next";
import { BrandLogo } from "@/components/brand-logo";
import { DeadlineAlertBanner } from "@/components/deadline-alert-banner";
import { ProducerBottomNav } from "@/components/producer-bottom-nav";
import { RetryButton } from "./retry-button";

export const metadata: Metadata = { title: "Sem internet · ARISBA Campo Limpo" };

/**
 * Página estática servida pelo Service Worker quando não há rede (no lugar de
 * qualquer tela que não está salva no aparelho, ex.: /inicio).
 * Usa <a> (navegação completa) para o SW responder do cache; mantém a barra
 * inferior para o produtor não ficar sem navegação offline.
 */
export default function OfflinePage() {
  return (
    <>
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-4 pb-32 pt-8">
        <BrandLogo size="md" eager />

        <svg viewBox="0 0 64 64" aria-hidden="true" className="h-20 w-20 text-green-900">
          <path
            d="M8 26a34 34 0 0 1 48 0M16 34a22 22 0 0 1 32 0M24 42a10 10 0 0 1 16 0"
            fill="none"
            stroke="currentColor"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <circle cx="32" cy="51" r="4" fill="currentColor" />
          <path d="M10 10l44 44" stroke="#b91c1c" strokeWidth="5" strokeLinecap="round" />
        </svg>

        <header className="flex flex-col gap-2">
          <h1 className="text-3xl font-bold text-neutral-950">Você está sem sinal</h1>
          <p className="text-lg text-neutral-900">
            Não foi possível abrir esta página agora. Quando a internet voltar, toque em “Tentar novamente”.
          </p>
        </header>

        {/* Lê só o IndexedDB do aparelho (HTML continua sem PII e estático). */}
        <DeadlineAlertBanner />

        <RetryButton />

        <a
          href="/prazos"
          className="flex min-h-12 items-center justify-center rounded-lg border-2 border-green-900 px-4 text-lg font-semibold text-green-950 hover:bg-green-50 focus:outline-none focus:ring-4 focus:ring-green-900/30"
        >
          Ver meus prazos salvos no aparelho
        </a>

        <a
          href="/agenda"
          className="flex min-h-12 items-center justify-center rounded-lg border-2 border-green-900 px-4 text-lg font-semibold text-green-950 hover:bg-green-50 focus:outline-none focus:ring-4 focus:ring-green-900/30"
        >
          Ver minha agenda salva no aparelho
        </a>

        <a
          href="/comprovantes"
          className="flex min-h-12 items-center justify-center rounded-lg border-2 border-green-900 px-4 text-lg font-semibold text-green-950 hover:bg-green-50 focus:outline-none focus:ring-4 focus:ring-green-900/30"
        >
          Ver meus comprovantes salvos no aparelho
        </a>

        <a
          href="/guia"
          className="flex min-h-12 items-center justify-center rounded-lg border-2 border-green-900 px-4 text-lg font-semibold text-green-950 hover:bg-green-50 focus:outline-none focus:ring-4 focus:ring-green-900/30"
        >
          Abrir o Guia de Preparo (funciona sem internet)
        </a>
      </main>
      <ProducerBottomNav />
    </>
  );
}
