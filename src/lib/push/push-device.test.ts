import { describe, expect, it } from "vitest";
import {
  disablePushOnDevice,
  enablePushOnDevice,
  getDeviceSubscription,
  refreshDeviceSubscription,
  subscriptionPayload,
  type PushDeviceDeps,
  type PushManagerLike,
  type PushSubscriptionLike,
  type SubscriptionPayload,
} from "./push-device";
import { urlBase64ToUint8Array } from "./vapid-public-key";

const VAPID_KEY =
  "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";
const OTHER_KEY =
  "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";

class FakeSubscription implements PushSubscriptionLike {
  unsubscribed = false;
  constructor(
    readonly endpoint: string,
    private readonly keys: Record<string, string | undefined> = { p256dh: "chave-p256dh", auth: "chave-auth" },
    readonly options = { applicationServerKey: urlBase64ToUint8Array(VAPID_KEY).buffer as ArrayBuffer | null },
  ) {}
  toJSON() {
    return { endpoint: this.endpoint, keys: this.keys };
  }
  async unsubscribe() {
    this.unsubscribed = true;
    return true;
  }
}

class FakePushManager implements PushManagerLike {
  current: FakeSubscription | null = null;
  subscribeCalls: { applicationServerKey: Uint8Array }[] = [];
  failSubscribe = false;
  async getSubscription() {
    return this.current && !this.current.unsubscribed ? this.current : null;
  }
  async subscribe(options: { userVisibleOnly: true; applicationServerKey: Uint8Array<ArrayBuffer> }) {
    this.subscribeCalls.push(options);
    if (this.failSubscribe) throw new Error("AbortError");
    this.current = new FakeSubscription("https://fcm.googleapis.com/fcm/send/novo");
    return this.current;
  }
}

function createDeps(overrides: Partial<PushDeviceDeps> = {}) {
  const manager = new FakePushManager();
  const calls = { saved: [] as SubscriptionPayload[], deleted: [] as string[], permissionRequests: 0 };
  let permission: NotificationPermission = "default";
  const deps: PushDeviceDeps = {
    getPushManager: async () => manager,
    currentPermission: () => permission,
    requestPermission: async () => {
      calls.permissionRequests += 1;
      permission = "granted";
      return permission;
    },
    isOnline: () => true,
    saveRemote: async (payload) => {
      calls.saved.push(payload);
      return true;
    },
    deleteRemote: async (endpoint) => {
      calls.deleted.push(endpoint);
      return true;
    },
    userAgent: "Mozilla/5.0 (Linux; Android 14)",
    ...overrides,
  };
  return { deps, manager, calls };
}

describe("subscriptionPayload", () => {
  it("extrai endpoint e chaves base64url", () => {
    const payload = subscriptionPayload(new FakeSubscription("https://push.example/1"), "UA");
    expect(payload).toEqual({ endpoint: "https://push.example/1", p256dh: "chave-p256dh", auth: "chave-auth", userAgent: "UA" });
  });

  it("sem chaves → null", () => {
    expect(subscriptionPayload(new FakeSubscription("https://push.example/1", {}))).toBeNull();
  });

  it("corta user agent gigante em 512 caracteres", () => {
    expect(subscriptionPayload(new FakeSubscription("https://push.example/1"), "x".repeat(900))?.userAgent).toHaveLength(512);
  });
});

describe("enablePushOnDevice", () => {
  it("fluxo feliz: pede permissão, inscreve com a chave VAPID e grava no servidor", async () => {
    const { deps, manager, calls } = createDeps();
    expect(await enablePushOnDevice(deps, VAPID_KEY)).toEqual({ ok: true });
    expect(calls.permissionRequests).toBe(1);
    expect(manager.subscribeCalls).toHaveLength(1);
    expect([...(manager.subscribeCalls[0]?.applicationServerKey ?? [])]).toEqual([...urlBase64ToUint8Array(VAPID_KEY)]);
    expect(calls.saved).toEqual([
      {
        endpoint: "https://fcm.googleapis.com/fcm/send/novo",
        p256dh: "chave-p256dh",
        auth: "chave-auth",
        userAgent: "Mozilla/5.0 (Linux; Android 14)",
      },
    ]);
  });

  it("sem internet → não pede permissão", async () => {
    const { deps, calls } = createDeps({ isOnline: () => false });
    expect(await enablePushOnDevice(deps, VAPID_KEY)).toEqual({ ok: false, reason: "offline" });
    expect(calls.permissionRequests).toBe(0);
  });

  it("permissão já concedida → não pergunta de novo", async () => {
    const { deps, calls } = createDeps({ currentPermission: () => "granted" });
    expect(await enablePushOnDevice(deps, VAPID_KEY)).toEqual({ ok: true });
    expect(calls.permissionRequests).toBe(0);
  });

  it.each([
    ["denied", "denied"],
    ["default", "dismissed"],
  ] as const)("usuário responde %s → %s, sem inscrever", async (answer, reason) => {
    const { deps, manager } = createDeps({ requestPermission: async () => answer });
    expect(await enablePushOnDevice(deps, VAPID_KEY)).toEqual({ ok: false, reason });
    expect(manager.subscribeCalls).toHaveLength(0);
  });

  it("sem Service Worker registrado → no_service_worker", async () => {
    const { deps } = createDeps({ getPushManager: async () => null });
    expect(await enablePushOnDevice(deps, VAPID_KEY)).toEqual({ ok: false, reason: "no_service_worker" });
  });

  it("falha no subscribe → subscribe_failed", async () => {
    const { deps, manager, calls } = createDeps();
    manager.failSubscribe = true;
    expect(await enablePushOnDevice(deps, VAPID_KEY)).toEqual({ ok: false, reason: "subscribe_failed" });
    expect(calls.saved).toHaveLength(0);
  });

  it("servidor recusa → desfaz a inscrição local (tela nunca mostra 'ativo' à toa)", async () => {
    const { deps, manager } = createDeps({ saveRemote: async () => false });
    expect(await enablePushOnDevice(deps, VAPID_KEY)).toEqual({ ok: false, reason: "save_failed" });
    expect(manager.current?.unsubscribed).toBe(true);
  });

  it("erro de rede no RPC é tratado como save_failed", async () => {
    const { deps, manager } = createDeps({
      saveRemote: async () => {
        throw new TypeError("Failed to fetch");
      },
    });
    expect(await enablePushOnDevice(deps, VAPID_KEY)).toEqual({ ok: false, reason: "save_failed" });
    expect(manager.current?.unsubscribed).toBe(true);
  });

  it("reaproveita a inscrição existente com a mesma chave", async () => {
    const { deps, manager, calls } = createDeps({ currentPermission: () => "granted" });
    manager.current = new FakeSubscription("https://web.push.apple.com/existente");
    expect(await enablePushOnDevice(deps, VAPID_KEY)).toEqual({ ok: true });
    expect(manager.subscribeCalls).toHaveLength(0);
    expect(calls.saved[0]?.endpoint).toBe("https://web.push.apple.com/existente");
  });
});

describe("getDeviceSubscription", () => {
  it("inscrição com outra chave VAPID é cancelada", async () => {
    const { deps, manager } = createDeps();
    const old = new FakeSubscription("https://push.example/velha", undefined, {
      applicationServerKey: urlBase64ToUint8Array(OTHER_KEY).buffer as ArrayBuffer,
    });
    manager.current = old;
    expect(await getDeviceSubscription(deps, VAPID_KEY)).toBeNull();
    expect(old.unsubscribed).toBe(true);
  });

  it("sem inscrição → null", async () => {
    const { deps } = createDeps();
    expect(await getDeviceSubscription(deps, VAPID_KEY)).toBeNull();
  });
});

describe("refreshDeviceSubscription", () => {
  it("regrava a inscrição existente (celular compartilhado: passa para o usuário logado)", async () => {
    const { deps, manager, calls } = createDeps();
    manager.current = new FakeSubscription("https://fcm.googleapis.com/fcm/send/compartilhado");
    expect(await refreshDeviceSubscription(deps, VAPID_KEY)).toBe(true);
    expect(calls.saved.map((s) => s.endpoint)).toEqual(["https://fcm.googleapis.com/fcm/send/compartilhado"]);
  });

  it("offline ou sem inscrição → não chama o servidor", async () => {
    const offline = createDeps({ isOnline: () => false });
    offline.manager.current = new FakeSubscription("https://push.example/1");
    expect(await refreshDeviceSubscription(offline.deps, VAPID_KEY)).toBe(false);
    expect(offline.calls.saved).toHaveLength(0);

    const empty = createDeps();
    expect(await refreshDeviceSubscription(empty.deps, VAPID_KEY)).toBe(false);
    expect(empty.calls.saved).toHaveLength(0);
  });
});

describe("disablePushOnDevice", () => {
  it("apaga no servidor e cancela no navegador", async () => {
    const { deps, manager, calls } = createDeps();
    const subscription = new FakeSubscription("https://fcm.googleapis.com/fcm/send/abc");
    manager.current = subscription;
    expect(await disablePushOnDevice(deps)).toEqual({ hadSubscription: true, remoteRemoved: true });
    expect(calls.deleted).toEqual(["https://fcm.googleapis.com/fcm/send/abc"]);
    expect(subscription.unsubscribed).toBe(true);
  });

  it("servidor fora do ar: ainda cancela no navegador", async () => {
    const { deps, manager } = createDeps({
      deleteRemote: async () => {
        throw new TypeError("Failed to fetch");
      },
    });
    const subscription = new FakeSubscription("https://fcm.googleapis.com/fcm/send/abc");
    manager.current = subscription;
    expect(await disablePushOnDevice(deps)).toEqual({ hadSubscription: true, remoteRemoved: false });
    expect(subscription.unsubscribed).toBe(true);
  });

  it("sem inscrição ou sem SW → nada a fazer", async () => {
    const { deps, calls } = createDeps();
    expect(await disablePushOnDevice(deps)).toEqual({ hadSubscription: false, remoteRemoved: false });
    expect(await disablePushOnDevice({ ...deps, getPushManager: async () => null })).toEqual({
      hadSubscription: false,
      remoteRemoved: false,
    });
    expect(calls.deleted).toHaveLength(0);
  });
});
