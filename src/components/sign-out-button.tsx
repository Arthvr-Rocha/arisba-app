"use client";

import type { FormEvent } from "react";
import { clearOfflineDb } from "@/lib/offline/db";

/** Limite para a limpeza local não travar o logout. */
const CLEANUP_TIMEOUT_MS = 1500;

/** Apaga dados do usuário no aparelho: IndexedDB e cascas no cache do SW (melhor esforço). */
async function clearLocalUserData(): Promise<void> {
  navigator.serviceWorker?.controller?.postMessage({ type: "CLEAR_USER_CACHES" });
  await clearOfflineDb();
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
      clearLocalUserData().catch(() => {}),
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
