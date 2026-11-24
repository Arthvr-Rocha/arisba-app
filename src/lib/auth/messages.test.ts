import { describe, expect, it } from "vitest";
import {
  CONFIG_AUTH_ERROR,
  GENERIC_AUTH_ERROR,
  OFFLINE_AUTH_ERROR,
  authErrorMessage,
  loginErrorFromQuery,
} from "./messages";

describe("authErrorMessage", () => {
  it("traduz códigos conhecidos do Supabase Auth", () => {
    expect(authErrorMessage({ code: "invalid_credentials", message: "Invalid login credentials" })).toBe(
      "E-mail ou senha incorretos.",
    );
  });

  it("detecta falta de conexão", () => {
    expect(authErrorMessage({ name: "AuthRetryableFetchError", message: "Failed to fetch" })).toBe(OFFLINE_AUTH_ERROR);
    expect(authErrorMessage(new TypeError("Failed to fetch"))).toBe(OFFLINE_AUTH_ERROR);
  });

  it("detecta configuração ausente", () => {
    expect(authErrorMessage({ name: "SupabaseConfigError" })).toBe(CONFIG_AUTH_ERROR);
  });

  it("não expõe mensagens técnicas desconhecidas", () => {
    expect(authErrorMessage(new Error("relation \"x\" does not exist at line 42"))).toBe(GENERIC_AUTH_ERROR);
    expect(authErrorMessage(null)).toBe(GENERIC_AUTH_ERROR);
  });
});

describe("loginErrorFromQuery", () => {
  it("mapeia apenas códigos conhecidos", () => {
    expect(loginErrorFromQuery("auth_callback")).toMatch(/link/);
    expect(loginErrorFromQuery("config")).toBe(CONFIG_AUTH_ERROR);
    expect(loginErrorFromQuery("<script>")).toBeNull();
    expect(loginErrorFromQuery(null)).toBeNull();
  });
});
