"use client";

import type { FormEvent } from "react";
import { clearOfflineDb } from "@/lib/offline/db";
import { createSignOutPushDeps } from "@/lib/push/browser-push";
import { disablePushOnDevice } from "@/lib/push/push-device";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

/** Limite para a limpeza local não travar o logout. */
const CLEANUP_TIMEOUT_MS = 1500;

/** Apaga dados do usuário no aparelho: IndexedDB e cascas no cache do SW (melhor esforço). */
async function clearLocalUserData(): Promise<void> {
  navigator.serviceWorker?.controller?.postMessage({ type: "CLEAR_USER_CACHES" });
  await clearOfflineDb();
}

/**
 * Celular compartilhado: o aparelho deslogado não pode continuar recebendo os
 * avisos de quem saiu. Apaga a linha no servidor (ainda com a sessão válida) e
 * cancela a inscrição no navegador — em paralelo, sem depender de rede.
 */
async function removeDevicePush(): Promise<void> {
  let supabase: ReturnType<typeof createSupabaseBrowserClient> | null = null;
  try {
    supabase = createSupabaseBrowserClient();
  } catch {
    supabase = null; // sem configuração: só cancela localmente
  }
  await disablePushOnDevice(createSignOutPushDeps(supabase));
}

/**
 * Botão "Sair": limpa os dados locais e então faz o POST nativo para
 * /auth/signout. Sem JavaScript, o formulário ainda funciona normalmente.
 */
export function SignOutButton() {
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    await Promise.race([
      Promise.allSettled([clearLocalUserData(), removeDevicePush()]),
      new Promise((resolve) => setTimeout(resolve, CLEANUP_TIMEOUT_MS)),
    ]);
    form.submit();
  }

  return (
    <form action="/auth/signout" method="post" onSubmit={handleSubmit}>
      <button
        type="submit"
        className="min-h-12 rounded-lg border-2 border-neutral-800 px-5 text-base font-semibold text-neutral-950 hover:bg-neutral-100 focus:outline-none focus:ring-4 focus:ring-neutral-800/30"
      >
        Sair
      </button>
    </form>
  );
}
