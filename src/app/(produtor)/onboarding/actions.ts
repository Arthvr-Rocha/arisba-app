"use server";

import { redirect } from "next/navigation";
import { CPF_CNPJ_MESSAGES, parseCpfCnpj, readCpfCnpjKind } from "@/domain/cpf-cnpj";
import { producerProfileSchema } from "@/domain/schemas";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type OnboardingField = "name" | "municipality" | "propertyName" | "phone" | "cpfCnpj";

/** `onboarding`: primeiro acesso (sem CPF/CNPJ). `profile`: Meus dados (com CPF/CNPJ). */
export type ProfileFormMode = "onboarding" | "profile";

export interface OnboardingState {
  message: string | null;
  fieldErrors: Partial<Record<OnboardingField, string>>;
  values: Record<OnboardingField, string>;
  /** Meus dados: alterações salvas. */
  saved?: boolean;
}

const FIELDS: readonly OnboardingField[] = ["name", "municipality", "propertyName", "phone", "cpfCnpj"];

function readValues(formData: FormData): Record<OnboardingField, string> {
  const get = (field: OnboardingField) => {
    const value = formData.get(field);
    return typeof value === "string" ? value : "";
  };
  return {
    name: get("name"),
    municipality: get("municipality"),
    propertyName: get("propertyName"),
    phone: get("phone"),
    cpfCnpj: get("cpfCnpj"),
  };
}

/**
 * Salva o perfil do produtor logado. Nunca envia `role` (protegido também no banco).
 * No primeiro acesso o CPF/CNPJ não é pedido (D-14); em Meus dados é opcional e
 * conferido pelos dígitos verificadores (vazio apaga: o próximo agendamento pede de novo).
 */
export async function saveProducerProfile(_previous: OnboardingState, formData: FormData): Promise<OnboardingState> {
  const mode: ProfileFormMode = formData.get("mode") === "profile" ? "profile" : "onboarding";
  const values = readValues(formData);
  const parsed = producerProfileSchema.safeParse(values);
  const fieldErrors: OnboardingState["fieldErrors"] = {};

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if (typeof field === "string" && (FIELDS as readonly string[]).includes(field)) {
        fieldErrors[field as OnboardingField] ??= issue.message;
      }
    }
  }

  let cpfCnpj: string | null = null;
  if (mode === "profile" && values.cpfCnpj.trim() !== "") {
    const parsedCpfCnpj = parseCpfCnpj(values.cpfCnpj, readCpfCnpjKind(formData.get("cpfCnpjKind")));
    if (parsedCpfCnpj.ok) cpfCnpj = parsedCpfCnpj.digits;
    else fieldErrors.cpfCnpj = CPF_CNPJ_MESSAGES[parsedCpfCnpj.reason];
  }

  if (!parsed.success || Object.keys(fieldErrors).length > 0) {
    return { message: "Revise os campos destacados.", fieldErrors, values };
  }

  const supabase = await createSupabaseServerClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (typeof userId !== "string") redirect(mode === "profile" ? "/login?next=%2Fperfil" : "/login?next=%2Fonboarding");

  const { data: updated, error } = await supabase
    .from("profiles")
    .update({
      name: parsed.data.name,
      municipality: parsed.data.municipality,
      property_name: parsed.data.propertyName ?? null,
      phone: parsed.data.phone ?? null,
      ...(mode === "profile" ? { cpf_cnpj: cpfCnpj } : {}),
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

  if (mode === "profile") return { message: null, fieldErrors: {}, values, saved: true };
  redirect("/inicio");
}
