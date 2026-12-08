import type { Metadata } from "next";
import { BrandLogo } from "@/components/brand-logo";
import Link from "next/link";
import type { ReactNode } from "react";
import { DeadlineAlertBanner } from "@/components/deadline-alert-banner";
import { LiftLink, RevealBlock, RevealGroup, RiseTitle } from "@/components/motion-ui";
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
    <LiftLink
      href={href}
      className="group flex min-h-20 items-center gap-4 surface-card p-4 transition-shadow hover:shadow-card-hover focus:outline-none focus-visible:ring-4 focus-visible:ring-green-800/40"
    >
      <span aria-hidden="true" className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-green-50 text-green-900">
        <svg viewBox="0 0 24 24" className="h-8 w-8">
          {icon}
        </svg>
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-xl font-bold text-neutral-950">{title}</span>
        <span className="text-base text-neutral-800">{description}</span>
      </span>
      <svg viewBox="0 0 24 24" aria-hidden="true" className="h-6 w-6 shrink-0 text-green-900 transition-transform group-hover:translate-x-0.5">
        <path d="M9 6l6 6-6 6" {...stroke} />
      </svg>
    </LiftLink>
  );
}

export default async function InicioPage() {
  const { profile } = await requireRouteAccess("/inicio");
  const firstName = profile?.name.trim().split(/\s+/)[0] ?? "";

  return (
    <>
      <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 pb-32 pt-8">
        <header>
          <RevealGroup className="flex flex-col gap-4">
          <BrandLogo size="md" eager />
          <RevealBlock className="hero-card flex flex-col gap-1 p-5">
            <RiseTitle text={`Olá, ${firstName}!`} className="text-3xl font-bold" />
            <p className="text-base text-green-50">
              Município: {profile?.municipality} ·{" "}
              <Link
                href="/perfil"
                className="rounded font-semibold text-white underline underline-offset-2 focus:outline-none focus-visible:ring-4 focus-visible:ring-white/60"
              >
                Meus dados
              </Link>
            </p>
          </RevealBlock>
          </RevealGroup>
        </header>

        <DeadlineAlertBanner />

        <nav aria-label="Atalhos">
          <RevealGroup className="grid gap-3">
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
          </RevealGroup>
        </nav>

        <SignOutButton />
      </main>
      <ProducerBottomNav />
    </>
  );
}
