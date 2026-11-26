import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { PushDeviceDeps, PushManagerLike } from "./push-device";

/** Push manager do SW já registrado (não espera `serviceWorker.ready`, que pode nunca resolver). */
async function getRegisteredPushManager(): Promise<PushManagerLike | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration("/");
  if (!registration || !("pushManager" in registration)) return null;
  return registration.pushManager as unknown as PushManagerLike;
}

/** Dependências reais (navegador + Supabase) para `push-device.ts`. */
export function createBrowserPushDeps(supabase: SupabaseClient<Database>): PushDeviceDeps {
  return {
    getPushManager: getRegisteredPushManager,
    currentPermission: () => (typeof Notification === "undefined" ? "denied" : Notification.permission),
    requestPermission: () => Notification.requestPermission(),
    isOnline: () => navigator.onLine,
    async saveRemote({ endpoint, p256dh, auth, userAgent }) {
      const { error } = await supabase.rpc("upsert_push_subscription", {
        p_endpoint: endpoint,
        p_p256dh: p256dh,
        p_auth: auth,
        p_user_agent: userAgent,
      });
      return !error;
    },
    async deleteRemote(endpoint) {
      const { error } = await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
      return !error;
    },
    userAgent: typeof navigator === "undefined" ? undefined : navigator.userAgent,
  };
}

/** Só o necessário para o logout: não depende de permissão nem de rede para cancelar localmente. */
export function createSignOutPushDeps(
  supabase: SupabaseClient<Database> | null,
): Pick<PushDeviceDeps, "getPushManager" | "deleteRemote"> {
  return {
    getPushManager: getRegisteredPushManager,
    async deleteRemote(endpoint) {
      if (!supabase || !navigator.onLine) return false;
      const { error } = await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
      return !error;
    },
  };
}
