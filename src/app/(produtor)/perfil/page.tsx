import type { Metadata } from "next";
import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { ProducerBottomNav } from "@/components/producer-bottom-nav";
import { formatCpfCnpj } from "@/domain/cpf-cnpj";
import { requireRouteAccess } from "@/lib/auth/guard";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { OnboardingForm } from "../onboarding/onboarding-form";

export const metadata: Metadata = { title: "Meus dados · ARISBA Campo Limpo" };

/** Meus dados: o Produtor corrige o perfil, inclusive o CPF/CNPJ. Só online (dados pessoais fora do cache). */
export default async function PerfilPage() {
  const { userId, profile } = await requireRouteAccess("/perfil");

  const supabase = await createSupabaseServerClient();
  const { data: extra } = await supabase
    .from("profiles")
    .select("property_name, phone, cpf_cnpj")
    .eq("id", userId ?? "")
    .maybeSingle();

  return (
    <>
      <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 pb-32 pt-8">
        <header className="flex flex-col gap-1">
          <BrandLogo size="md" eager className="mb-2" />
          <Link href="/inicio" className="text-base font-semibold text-green-900 underline">
            ← Voltar ao início
          </Link>
          <h1 className="text-3xl font-bold text-neutral-950">Meus dados</h1>
          <p className="text-base text-neutral-800">Corrija seus dados quando precisar.</p>
        </header>
        <OnboardingForm
          mode="profile"
          initialValues={{
            name: profile?.name ?? "",
            municipality: profile?.municipality ?? "",
            propertyName: extra?.property_name ?? "",
            phone: extra?.phone ?? "",
            cpfCnpj: extra?.cpf_cnpj ? formatCpfCnpj(extra.cpf_cnpj) : "",
          }}
        />
      </main>
      <ProducerBottomNav />
    </>
  );
}
