"use server";

import { redirect } from "next/navigation";
import { producerProfileSchema } from "@/domain/schemas";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type OnboardingField = "name" | "municipality" | "propertyName" | "phone";

export interface OnboardingState {
  message: string | null;
  fieldErrors: Partial<Record<OnboardingField, string>>;
  values: Record<OnboardingField, string>;
}

const FIELDS: readonly OnboardingField[] = ["name", "municipality", "propertyName", "phone"];

function readValues(formData: FormData): Record<OnboardingField, string> {
  const get = (field: OnboardingField) => {
    const value = formData.get(field);
    return typeof value === "string" ? value : "";
  };
  return { name: get("name"), municipality: get("municipality"), propertyName: get("propertyName"), phone: get("phone") };
}

/** Salva o perfil do produtor logado. Nunca envia `role` (protegido também no banco). */
export async function saveProducerProfile(_previous: OnboardingState, formData: FormData): Promise<OnboardingState> {
  const values = readValues(formData);
  const parsed = producerProfileSchema.safeParse(values);

  if (!parsed.success) {
    const fieldErrors: OnboardingState["fieldErrors"] = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if (typeof field === "string" && (FIELDS as readonly string[]).includes(field)) {
        fieldErrors[field as OnboardingField] ??= issue.message;
      }
    }
    return { message: "Revise os campos destacados.", fieldErrors, values };
  }

  const supabase = await createSupabaseServerClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (typeof userId !== "string") redirect("/login?next=%2Fonboarding");

  const { data: updated, error } = await supabase
    .from("profiles")
    .update({
      name: parsed.data.name,
      municipality: parsed.data.municipality,
      property_name: parsed.data.propertyName ?? null,
      phone: parsed.data.phone ?? null,
    })
    .eq("id", userId)
    .select("id");

  if (error || !updated || updated.length === 0) {
    return {
      message: "Não foi possível salvar agora. Verifique a conexão e tente novamente.",
      fieldErrors: {},
      values,
    };
  }

  redirect("/inicio");
}
