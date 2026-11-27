import type { Metadata } from "next";
import { BrandLogo } from "@/components/brand-logo";
import { requireRouteAccess } from "@/lib/auth/guard";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { OnboardingForm } from "./onboarding-form";

export const metadata: Metadata = { title: "Seus dados · ARISBA Campo Limpo" };

export default async function OnboardingPage() {
  const { userId, profile } = await requireRouteAccess("/onboarding");

  const supabase = await createSupabaseServerClient();
  const { data: extra } = await supabase
    .from("profiles")
    .select("property_name, phone")
    .eq("id", userId ?? "")
    .maybeSingle();

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 px-4 py-8">
      <header className="flex flex-col gap-1">
        <BrandLogo size="md" eager className="mb-2" />
        <p className="text-sm font-semibold uppercase tracking-wide text-green-800">Primeiro acesso</p>
        <h1 className="text-3xl font-bold text-neutral-950">Seus dados</h1>
        <p className="text-base text-neutral-800">
          Usamos estas informações para organizar o recebimento das embalagens no seu município.
        </p>
      </header>
      <OnboardingForm
        initialValues={{
          name: profile?.name ?? "",
          municipality: profile?.municipality ?? "",
          propertyName: extra?.property_name ?? "",
          phone: extra?.phone ?? "",
          cpfCnpj: "",
        }}
      />
    </main>
  );
}
