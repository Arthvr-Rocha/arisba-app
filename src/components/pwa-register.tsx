"use client";

import { useEffect } from "react";

/** Id do build (next.config.ts). Muda a cada deploy → o navegador reinstala o SW. */
const BUILD_ID = process.env.NEXT_PUBLIC_APP_BUILD_ID ?? "dev";

/**
 * Registra /sw.js?build=<id> somente no build de produção, em HTTPS ou localhost.
 * Em desenvolvimento não registra (evita cache de chunks do HMR).
 */
export function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    const { protocol, hostname } = window.location;
    const isLocalhost = hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
    if (protocol !== "https:" && !isLocalhost) return;

    const scriptUrl = `/sw.js?build=${encodeURIComponent(BUILD_ID)}`;
    navigator.serviceWorker.register(scriptUrl, { scope: "/", updateViaCache: "none" }).catch(() => {
      // Sem SW o app continua funcionando online; nada a mostrar ao usuário.
    });
  }, []);

  return null;
}
