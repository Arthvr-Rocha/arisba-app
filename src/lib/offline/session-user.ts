import { getMeta, setMeta } from "./db";

/** Último usuário logado neste aparelho (apagado no logout junto com o IndexedDB). */
const LAST_USER_META_KEY = "session_user_id";

/**
 * Identifica o usuário sem depender de rede: sessão local do Supabase (cookie)
 * e, se ela não puder ser lida offline, o último usuário salvo no aparelho.
 */
export async function resolveOfflineUserId(getSessionUserId: () => Promise<string | null>): Promise<string | null> {
  try {
    const id = await getSessionUserId();
    if (id) {
      await setMeta(LAST_USER_META_KEY, id).catch(() => {});
      return id;
    }
  } catch {
    // offline com token expirado: segue para o fallback local
  }
  return (await getMeta<string>(LAST_USER_META_KEY).catch(() => undefined)) ?? null;
}

/** Pede ao Service Worker para guardar a casca (HTML sem PII) de uma página autenticada. */
export function requestShellCache(path: "/prazos" | "/agenda" | "/comprovantes"): void {
  if (typeof navigator === "undefined" || !navigator.onLine) return;
  navigator.serviceWorker?.controller?.postMessage({ type: "CACHE_SHELL", path });
}
