"use client";

import { useState, type FormEvent } from "react";
import { authErrorMessage, CONFIG_AUTH_ERROR } from "@/lib/auth/messages";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Mode = "signin" | "signup" | "magic";
type Status =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "info"; message: string };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 6;

const SUBMIT_LABEL: Record<Mode, string> = {
  signin: "Entrar",
  signup: "Criar conta",
  magic: "Enviar link de acesso",
};

const inputClass =
  "min-h-12 w-full rounded-lg border-2 border-neutral-700 bg-white px-3 text-lg text-neutral-950 " +
  "focus:border-green-800 focus:outline-none focus:ring-2 focus:ring-green-800/40";
const primaryButtonClass =
  "min-h-12 w-full rounded-full bg-green-800 px-4 text-lg font-semibold text-white " +
  "hover:bg-green-900 focus:outline-none focus:ring-4 focus:ring-green-800/40 disabled:opacity-60";
const secondaryButtonClass =
  "min-h-12 w-full rounded-full border-2 border-green-800 px-4 text-base font-semibold text-green-900 " +
  "hover:bg-green-50 focus:outline-none focus:ring-4 focus:ring-green-800/30";

export function LoginForm({ next, initialError }: { next: string; initialError: string | null }) {
  const [mode, setMode] = useState<Mode>("signin");
  const [status, setStatus] = useState<Status>(
    initialError ? { kind: "error", message: initialError } : { kind: "idle" },
  );
  const loading = status.kind === "loading";

  function switchMode(nextMode: Mode) {
    setMode(nextMode);
    setStatus({ kind: "idle" });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");

    if (!EMAIL_PATTERN.test(email)) {
      setStatus({ kind: "error", message: "Informe um e-mail válido." });
      return;
    }
    if (mode !== "magic" && password.length < MIN_PASSWORD_LENGTH) {
      setStatus({ kind: "error", message: `A senha precisa ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.` });
      return;
    }

    let supabase: ReturnType<typeof createSupabaseBrowserClient>;
    try {
      supabase = createSupabaseBrowserClient();
    } catch {
      setStatus({ kind: "error", message: CONFIG_AUTH_ERROR });
      return;
    }

    setStatus({ kind: "loading" });
    const emailRedirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

    try {
      if (mode === "magic") {
        const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo } });
        if (error) throw error;
        setStatus({
          kind: "info",
          message: `Enviamos um link de acesso para ${email}. Abra o link neste mesmo aparelho e navegador.`,
        });
        return;
      }

      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo } });
        if (error) throw error;
        if (data.session) {
          window.location.assign(next);
          return;
        }
        setStatus({
          kind: "info",
          message: `Conta criada. Confirme pelo link enviado para ${email} e depois entre.`,
        });
        return;
      }

      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      window.location.assign(next);
    } catch (error) {
      setStatus({ kind: "error", message: authErrorMessage(error) });
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div role="tablist" aria-label="Forma de acesso" className="grid grid-cols-2 gap-2">
        <button
          type="button"
          role="tab"
          aria-selected={mode !== "magic"}
          onClick={() => switchMode("signin")}
          className={`min-h-12 rounded-full border-2 px-3 text-base font-semibold ${
            mode !== "magic" ? "border-green-800 bg-green-800 text-white" : "border-neutral-700 text-neutral-900"
          }`}
        >
          E-mail e senha
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "magic"}
          onClick={() => switchMode("magic")}
          className={`min-h-12 rounded-full border-2 px-3 text-base font-semibold ${
            mode === "magic" ? "border-green-800 bg-green-800 text-white" : "border-neutral-700 text-neutral-900"
          }`}
        >
          Link por e-mail
        </button>
      </div>

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-base font-semibold text-neutral-950">
          E-mail
          <input
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            required
            className={inputClass}
          />
        </label>

        {mode !== "magic" && (
          <label className="flex flex-col gap-1 text-base font-semibold text-neutral-950">
            Senha
            <input
              name="password"
              type="password"
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              minLength={MIN_PASSWORD_LENGTH}
              required
              className={inputClass}
            />
          </label>
        )}

        {mode === "magic" && (
          <p className="text-base text-neutral-800">
            Você recebe um link no e-mail e entra sem precisar de senha.
          </p>
        )}

        <div aria-live="polite">
          {status.kind === "error" && (
            <p role="alert" className="rounded-lg border-2 border-red-700 bg-red-50 p-3 text-base text-red-900">
              {status.message}
            </p>
          )}
          {status.kind === "info" && (
            <p className="rounded-lg border-2 border-green-800 bg-green-50 p-3 text-base text-green-950">
              {status.message}
            </p>
          )}
        </div>

        <button type="submit" disabled={loading} className={primaryButtonClass}>
          {loading ? "Aguarde…" : SUBMIT_LABEL[mode]}
        </button>
      </form>

      {mode !== "magic" && (
        <button
          type="button"
          onClick={() => switchMode(mode === "signin" ? "signup" : "signin")}
          className={secondaryButtonClass}
        >
          {mode === "signin" ? "Não tem conta? Criar conta" : "Já tem conta? Entrar"}
        </button>
      )}
    </div>
  );
}
