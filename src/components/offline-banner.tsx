"use client";

import { useOnlineStatus } from "@/lib/offline/use-online-status";

/** Faixa fixa no topo enquanto o aparelho estiver sem internet. */
export function OfflineBanner() {
  const online = useOnlineStatus();
  if (online) return null;

  return (
    <div
      role="status"
      className="sticky top-0 z-50 bg-amber-300 px-4 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] text-center text-base font-bold text-neutral-950"
    >
      Sem internet — conteúdos salvos continuam disponíveis
    </div>
  );
}
