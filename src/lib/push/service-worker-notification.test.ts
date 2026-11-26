import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

/**
 * Carrega o `public/sw.js` real num contexto isolado com um `self` falso e
 * dispara o `notificationclick` — sem browser, sem dependência nova.
 */
const SW_SOURCE = readFileSync(fileURLToPath(new URL("../../../public/sw.js", import.meta.url)), "utf8");
const ORIGIN = "https://app.arisba.test";

interface FakeClient {
  url: string;
  focus: ReturnType<typeof vi.fn>;
  navigate: ReturnType<typeof vi.fn>;
}

function fakeClient(path: string, options: { focusFails?: boolean; navigateResult?: unknown } = {}): FakeClient {
  return {
    url: `${ORIGIN}${path}`,
    focus: vi.fn(() => (options.focusFails ? Promise.reject(new Error("InvalidAccessError")) : Promise.resolve())),
    navigate: vi.fn(() => Promise.resolve("navigateResult" in options ? options.navigateResult : {})),
  };
}

async function clickNotification(windows: FakeClient[], data: unknown = { url: "/prazos" }) {
  const listeners = new Map<string, (event: unknown) => void>();
  const openWindow = vi.fn(() => Promise.resolve(null));
  const self = {
    location: new URL(`${ORIGIN}/sw.js?build=teste`),
    addEventListener: (type: string, listener: (event: unknown) => void) => listeners.set(type, listener),
    clients: { matchAll: vi.fn(() => Promise.resolve(windows)), openWindow },
    registration: {},
  };
  runInNewContext(SW_SOURCE, { self, URL, console });

  let pending: Promise<unknown> = Promise.resolve();
  const close = vi.fn();
  listeners.get("notificationclick")?.({
    notification: { data, close },
    waitUntil: (promise: Promise<unknown>) => {
      pending = promise;
    },
  });
  await pending;
  return { openWindow, close };
}

describe("sw.js notificationclick", () => {
  it("janela já em /prazos: só foca, sem recarregar nem abrir outra", async () => {
    const client = fakeClient("/prazos");
    const { openWindow, close } = await clickNotification([client]);
    expect(close).toHaveBeenCalled();
    expect(client.focus).toHaveBeenCalled();
    expect(client.navigate).not.toHaveBeenCalled();
    expect(openWindow).not.toHaveBeenCalled();
  });

  it("janela em outra tela: foca e navega para o destino", async () => {
    const client = fakeClient("/inicio");
    const { openWindow } = await clickNotification([client]);
    expect(client.navigate).toHaveBeenCalledWith("/prazos");
    expect(openWindow).not.toHaveBeenCalled();
  });

  it("query diferente conta como outra tela", async () => {
    const client = fakeClient("/prazos?filtro=vencidas");
    await clickNotification([client]);
    expect(client.navigate).toHaveBeenCalledWith("/prazos");
  });

  it("focus() recusado não aborta: abre janela nova", async () => {
    const client = fakeClient("/prazos", { focusFails: true });
    const { openWindow } = await clickNotification([client]);
    expect(client.navigate).not.toHaveBeenCalled();
    expect(openWindow).toHaveBeenCalledWith("/prazos");
  });

  it("navigate() sem resultado: abre janela nova", async () => {
    const client = fakeClient("/inicio", { navigateResult: null });
    const { openWindow } = await clickNotification([client]);
    expect(openWindow).toHaveBeenCalledWith("/prazos");
  });

  it("sem janela aberta: abre o destino", async () => {
    const { openWindow } = await clickNotification([], { url: "/agenda" });
    expect(openWindow).toHaveBeenCalledWith("/agenda");
  });

  it("URL externa no payload cai no padrão /prazos", async () => {
    const { openWindow } = await clickNotification([], { url: "https://golpe.example.com/prazos" });
    expect(openWindow).toHaveBeenCalledWith("/prazos");
  });
});
