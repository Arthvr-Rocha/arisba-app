import type { Metadata } from "next";
import { BrandLogo } from "@/components/brand-logo";
import Link from "next/link";
import type { ReactNode } from "react";
import { DeadlineAlertBanner } from "@/components/deadline-alert-banner";
import { ProducerBottomNav } from "@/components/producer-bottom-nav";
import { SignOutButton } from "@/components/sign-out-button";
import { requireRouteAccess } from "@/lib/auth/guard";

export const metadata: Metadata = { title: "Início · ARISBA Campo Limpo" };

const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

function ShortcutCard({
  href,
  title,
  description,
  icon,
}: {
  href: string;
  title: string;
  description: string;
  icon: ReactNode;
}) {
  return (
    <Link
      href={href}
      className="flex min-h-20 items-center gap-4 rounded-xl border-2 border-neutral-300 bg-white p-4 hover:border-green-800 focus:outline-none focus-visible:ring-4 focus-visible:ring-green-800/40"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className="h-10 w-10 shrink-0 text-green-900">
        {icon}
      </svg>
      <span className="flex flex-col gap-0.5">
        <span className="text-xl font-bold text-neutral-950">{title}</span>
        <span className="text-base text-neutral-800">{description}</span>
      </span>
    </Link>
  );
}

export default async function InicioPage() {
  const { profile } = await requireRouteAccess("/inicio");
  const firstName = profile?.name.trim().split(/\s+/)[0] ?? "";

  return (
    <>
      <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 pb-32 pt-8">
        <header className="flex flex-col gap-1">
          <BrandLogo size="md" eager className="mb-2" />
          <h1 className="text-3xl font-bold text-neutral-950">Olá, {firstName}!</h1>
          <p className="text-base text-neutral-800">
            Município: {profile?.municipality} ·{" "}
            <Link href="/perfil" className="font-semibold text-green-900 underline">
              Meus dados
            </Link>
          </p>
        </header>

        <DeadlineAlertBanner />

        <nav aria-label="Atalhos" className="grid gap-3">
          <ShortcutCard
            href="/prazos"
            title="Meus Prazos"
            description="Notas fiscais e quantos dias faltam para devolver as embalagens."
            icon={<path d="M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" {...stroke} />}
          />
          <ShortcutCard
            href="/agenda"
            title="Agenda de Entregas"
            description="Recebimentos itinerantes no seu município e Unidade Fixa."
            icon={<path d="M4 6h16v14H4zM4 10h16M9 3v4M15 3v4" {...stroke} />}
          />
          <ShortcutCard
            href="/comprovantes"
            title="Meus Comprovantes"
            description="Comprovantes de devolução para os órgãos de fiscalização, mesmo sem internet."
            icon={<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" {...stroke} />}
          />
          <ShortcutCard
            href="/guia"
            title="Guia de Preparo"
            description="Tríplice lavagem e separação. Funciona sem internet."
            icon={<path d="M5 4h10l4 4v12H5zM15 4v4h4M8 12h8M8 16h6" {...stroke} />}
          />
        </nav>

        <SignOutButton />
      </main>
      <ProducerBottomNav />
    </>
  );
}
