import { describe, expect, it } from "vitest";
import { detectIos, resolvePushAvailability, type PushEnvironment } from "./push-support";

const KEY = "chave-publica";

const ANDROID_CHROME: PushEnvironment = {
  hasServiceWorker: true,
  hasPushManager: true,
  hasNotification: true,
  isStandalone: false,
  isIos: false,
  permission: "default",
};

const IPHONE_SAFARI: PushEnvironment = {
  hasServiceWorker: true,
  hasPushManager: false,
  hasNotification: false,
  isStandalone: false,
  isIos: true,
  permission: null,
};

describe("detectIos", () => {
  it.each([
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile/15E148 Safari/604.1", "iPhone", 5],
    ["Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X) AppleWebKit/605.1.15", "iPad", 5],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.4 Safari/605.1.15", "MacIntel", 5],
  ])("iOS/iPadOS: %s", (userAgent, platform, maxTouchPoints) => {
    expect(detectIos({ userAgent, platform, maxTouchPoints })).toBe(true);
  });

  it.each([
    ["Mozilla/5.0 (Linux; Android 14; SM-A146M) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36", "Linux armv8l", 5],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.4 Safari/605.1.15", "MacIntel", 0],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36", "Win32", 0],
  ])("não iOS: %s", (userAgent, platform, maxTouchPoints) => {
    expect(detectIos({ userAgent, platform, maxTouchPoints })).toBe(false);
  });
});

describe("resolvePushAvailability", () => {
  it("sem chave VAPID no build → not_configured (mesmo no iPhone)", () => {
    expect(resolvePushAvailability(ANDROID_CHROME, null)).toBe("not_configured");
    expect(resolvePushAvailability(IPHONE_SAFARI, null)).toBe("not_configured");
  });

  it("iPhone no Safari (não instalado) → pede para Adicionar à Tela de Início", () => {
    expect(resolvePushAvailability(IPHONE_SAFARI, KEY)).toBe("ios_needs_install");
  });

  it("iPhone instalado na Tela de Início com push (iOS 16.4+) → ready", () => {
    const installed = { ...IPHONE_SAFARI, isStandalone: true, hasPushManager: true, hasNotification: true, permission: "default" as const };
    expect(resolvePushAvailability(installed, KEY)).toBe("ready");
  });

  it("iPhone instalado mas iOS antigo (sem PushManager) → unsupported", () => {
    expect(resolvePushAvailability({ ...IPHONE_SAFARI, isStandalone: true }, KEY)).toBe("unsupported");
  });

  it.each(["hasServiceWorker", "hasPushManager", "hasNotification"] as const)("sem %s → unsupported", (feature) => {
    expect(resolvePushAvailability({ ...ANDROID_CHROME, [feature]: false }, KEY)).toBe("unsupported");
  });

  it("permissão bloqueada → denied", () => {
    expect(resolvePushAvailability({ ...ANDROID_CHROME, permission: "denied" }, KEY)).toBe("denied");
  });

  it.each(["default", "granted"] as const)("permissão %s → ready", (permission) => {
    expect(resolvePushAvailability({ ...ANDROID_CHROME, permission }, KEY)).toBe("ready");
  });
});
