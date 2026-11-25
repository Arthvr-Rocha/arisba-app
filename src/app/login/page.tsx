import type { Metadata } from "next";
import { BrandLogo } from "@/components/brand-logo";
import { loginErrorFromQuery } from "@/lib/auth/messages";
import { sanitizeNextPath } from "@/lib/auth/routing";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Entrar · ARISBA Campo Limpo" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const next = sanitizeNextPath(first(params.next));
  const initialError = loginErrorFromQuery(first(params.error));

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-4 py-8">
      <header className="flex flex-col gap-1">
        <BrandLogo size="lg" eager className="mb-3" />
        <h1 className="text-3xl font-bold text-neutral-950">Entrar no app</h1>
        <p className="text-base text-neutral-800">Devolução de embalagens vazias de defensivos agrícolas.</p>
      </header>
      <LoginForm next={next} initialError={initialError} />
      <footer className="pt-2 text-center">
        <a
          href="/guia"
          className="inline-flex min-h-12 items-center text-base font-semibold text-green-900 underline underline-offset-4"
        >
          Consultar Guia de Preparo (funciona sem internet)
        </a>
      </footer>
    </main>
  );
}
