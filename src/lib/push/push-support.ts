/**
 * Detecção pura do suporte a Web Push (sem tocar em `window` nas regras).
 *
 * iPhone/iPad: o Web Push só existe a partir do iOS 16.4 e SOMENTE quando o
 * app foi adicionado à Tela de Início pelo Safari (modo `standalone`). No
 * Safari comum `PushManager` nem aparece, por isso o caso iOS é checado
 * antes do "sem suporte".
 */

export type PushPermission = "default" | "granted" | "denied";

export interface PushEnvironment {
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  hasNotification: boolean;
  isStandalone: boolean;
  isIos: boolean;
  permission: PushPermission | null;
}

export type PushAvailability = "not_configured" | "ios_needs_install" | "unsupported" | "denied" | "ready";

export interface DeviceHints {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
}

/** iPhone, iPod ou iPad (o iPadOS se apresenta como "Macintosh" com tela de toque). */
export function detectIos({ userAgent, platform = "", maxTouchPoints = 0 }: DeviceHints): boolean {
  if (/iPhone|iPad|iPod/i.test(userAgent) || /iPhone|iPad|iPod/i.test(platform)) return true;
  const looksLikeMac = /Macintosh/i.test(userAgent) || platform === "MacIntel";
  return looksLikeMac && maxTouchPoints > 1;
}

export function resolvePushAvailability(env: PushEnvironment, vapidPublicKey: string | null): PushAvailability {
  if (!vapidPublicKey) return "not_configured";
  if (env.isIos && !env.isStandalone) return "ios_needs_install";
  if (!env.hasServiceWorker || !env.hasPushManager || !env.hasNotification) return "unsupported";
  if (env.permission === "denied") return "denied";
  return "ready";
}

/** Lê o ambiente do navegador (chamar só no cliente). */
export function readPushEnvironment(): PushEnvironment {
  const nav = navigator as Navigator & { standalone?: boolean };
  const hasNotification = typeof Notification !== "undefined";
  return {
    hasServiceWorker: "serviceWorker" in navigator,
    hasPushManager: typeof window !== "undefined" && "PushManager" in window,
    hasNotification,
    isStandalone: window.matchMedia?.("(display-mode: standalone)").matches === true || nav.standalone === true,
    isIos: detectIos({ userAgent: navigator.userAgent, platform: navigator.platform, maxTouchPoints: navigator.maxTouchPoints }),
    permission: hasNotification ? (Notification.permission as PushPermission) : null,
  };
}
