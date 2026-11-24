"use client";

import { useSyncExternalStore } from "react";

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

const getOnline = () => navigator.onLine;
const getServerOnline = () => true;

/** Faixa fixa no topo enquanto o aparelho estiver sem internet. */
export function OfflineBanner() {
  const online = useSyncExternalStore(subscribe, getOnline, getServerOnline);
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
