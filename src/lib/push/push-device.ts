import { sameApplicationServerKey, urlBase64ToUint8Array } from "./vapid-public-key";

/**
 * Ativar/desativar os avisos neste aparelho. Todas as dependências do
 * navegador e do Supabase são injetadas para os fluxos serem testáveis.
 */

export interface PushSubscriptionLike {
  endpoint: string;
  options?: { applicationServerKey?: ArrayBuffer | null };
  toJSON(): { endpoint?: string; keys?: Record<string, string | undefined> };
  unsubscribe(): Promise<boolean>;
}

export interface PushManagerLike {
  getSubscription(): Promise<PushSubscriptionLike | null>;
  subscribe(options: { userVisibleOnly: true; applicationServerKey: Uint8Array<ArrayBuffer> }): Promise<PushSubscriptionLike>;
}

export interface SubscriptionPayload {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string | null;
}

export interface PushDeviceDeps {
  /** Push manager do Service Worker ativo, ou `null` se não houver SW registrado. */
  getPushManager(): Promise<PushManagerLike | null>;
  currentPermission(): NotificationPermission;
  requestPermission(): Promise<NotificationPermission>;
  isOnline(): boolean;
  /** `supabase.rpc("upsert_push_subscription")`: `true` se gravou. */
  saveRemote(payload: SubscriptionPayload): Promise<boolean>;
  /** `delete` em `push_subscriptions` pelo endpoint: `true` se a chamada deu certo. */
  deleteRemote(endpoint: string): Promise<boolean>;
  userAgent?: string;
}

export type EnablePushFailure = "offline" | "denied" | "dismissed" | "no_service_worker" | "subscribe_failed" | "save_failed";

export type EnablePushResult = { ok: true } | { ok: false; reason: EnablePushFailure };

export const PUSH_MESSAGES: Record<EnablePushFailure, string> = {
  offline: "Conecte-se à internet para ativar os avisos.",
  denied: "Os avisos foram bloqueados neste navegador. Veja abaixo como liberar.",
  dismissed: "Você não confirmou a permissão. Toque de novo e escolha “Permitir”.",
  no_service_worker: "O app ainda está sendo preparado neste aparelho. Recarregue a página e tente de novo.",
  subscribe_failed: "Não foi possível ativar os avisos neste navegador. Tente de novo mais tarde.",
  save_failed: "Não foi possível salvar a ativação. Verifique a internet e tente de novo.",
};

/** Extrai endpoint e chaves (`p256dh`, `auth`) já em base64url. */
export function subscriptionPayload(subscription: PushSubscriptionLike, userAgent?: string): SubscriptionPayload | null {
  const json = subscription.toJSON();
  const endpoint = json.endpoint ?? subscription.endpoint;
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;
  if (!endpoint || !p256dh || !auth) return null;
  return { endpoint, p256dh, auth, userAgent: userAgent?.slice(0, 512) || null };
}

/**
 * Inscrição atual deste aparelho. Se foi criada com outra chave VAPID
 * (chave trocada no servidor), cancela e responde `null`.
 */
export async function getDeviceSubscription(
  deps: PushDeviceDeps,
  vapidPublicKey: string,
): Promise<PushSubscriptionLike | null> {
  const manager = await deps.getPushManager();
  const subscription = await manager?.getSubscription();
  if (!subscription) return null;
  if (!sameApplicationServerKey(subscription.options?.applicationServerKey, vapidPublicKey)) {
    await subscription.unsubscribe().catch(() => false);
    return null;
  }
  return subscription;
}

/**
 * Pede a permissão (sempre a partir de um clique), inscreve no push e grava
 * no servidor. Se a gravação falhar, desfaz a inscrição local para a tela
 * nunca dizer "ativo" sem o servidor saber.
 */
export async function enablePushOnDevice(deps: PushDeviceDeps, vapidPublicKey: string): Promise<EnablePushResult> {
  if (!deps.isOnline()) return { ok: false, reason: "offline" };

  // Primeiro passo do clique: o Safari só mostra o pedido dentro do gesto do usuário.
  let permission = deps.currentPermission();
  if (permission !== "granted") permission = await deps.requestPermission();
  if (permission === "denied") return { ok: false, reason: "denied" };
  if (permission !== "granted") return { ok: false, reason: "dismissed" };

  const manager = await deps.getPushManager();
  if (!manager) return { ok: false, reason: "no_service_worker" };

  let subscription: PushSubscriptionLike;
  try {
    subscription =
      (await getDeviceSubscription(deps, vapidPublicKey)) ??
      (await manager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) }));
  } catch {
    return { ok: false, reason: "subscribe_failed" };
  }

  const payload = subscriptionPayload(subscription, deps.userAgent);
  const saved = payload ? await deps.saveRemote(payload).catch(() => false) : false;
  if (!saved) {
    await subscription.unsubscribe().catch(() => false);
    return { ok: false, reason: payload ? "save_failed" : "subscribe_failed" };
  }
  return { ok: true };
}

/**
 * Regrava a inscrição existente para o usuário logado (celular compartilhado:
 * o endpoint passa para quem está usando o app agora). Silencioso.
 */
export async function refreshDeviceSubscription(deps: PushDeviceDeps, vapidPublicKey: string): Promise<boolean> {
  if (!deps.isOnline()) return false;
  const subscription = await getDeviceSubscription(deps, vapidPublicKey);
  const payload = subscription ? subscriptionPayload(subscription, deps.userAgent) : null;
  if (!payload) return false;
  return deps.saveRemote(payload).catch(() => false);
}

export interface DisablePushResult {
  /** Havia inscrição neste aparelho. */
  hadSubscription: boolean;
  /** Linha removida do servidor (offline: o job apaga ao receber 404/410). */
  remoteRemoved: boolean;
}

/**
 * Desativa neste aparelho: cancela no navegador e apaga a linha no servidor
 * em paralelo (nenhum dos dois depende do outro). Usado também no logout.
 */
export async function disablePushOnDevice(deps: Pick<PushDeviceDeps, "getPushManager" | "deleteRemote">): Promise<DisablePushResult> {
  const manager = await deps.getPushManager();
  const subscription = await manager?.getSubscription();
  if (!subscription) return { hadSubscription: false, remoteRemoved: false };

  const [remote] = await Promise.allSettled([
    deps.deleteRemote(subscription.endpoint),
    subscription.unsubscribe(),
  ]);
  return { hadSubscription: true, remoteRemoved: remote.status === "fulfilled" && remote.value };
}
