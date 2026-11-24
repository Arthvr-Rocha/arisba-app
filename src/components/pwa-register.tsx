"use client";

import { useEffect } from "react";

/**
 * Registra /sw.js somente no build de produção, em HTTPS ou localhost.
 * Em desenvolvimento não registra (evita cache de chunks do HMR).
 */
export function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    const { protocol, hostname } = window.location;
    const isLocalhost = hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
    if (protocol !== "https:" && !isLocalhost) return;

    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
      // Sem SW o app continua funcionando online; nada a mostrar ao usuário.
    });
  }, []);

  return null;
}
