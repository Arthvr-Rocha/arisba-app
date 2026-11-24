/** Mensagens de erro de autenticação em pt-BR (nunca expõe detalhes técnicos). */

const MESSAGES_BY_CODE: Record<string, string> = {
  invalid_credentials: "E-mail ou senha incorretos.",
  email_not_confirmed: "Confirme seu e-mail pelo link que enviamos antes de entrar.",
  user_already_exists: "Já existe uma conta com este e-mail. Use “Entrar”.",
  email_exists: "Já existe uma conta com este e-mail. Use “Entrar”.",
  weak_password: "Senha fraca. Use pelo menos 6 caracteres, misturando letras e números.",
  email_address_invalid: "E-mail inválido. Confira o endereço digitado.",
  over_email_send_rate_limit: "Muitos e-mails enviados. Aguarde alguns minutos e tente de novo.",
  over_request_rate_limit: "Muitas tentativas. Aguarde alguns minutos e tente de novo.",
  signup_disabled: "Novos cadastros estão temporariamente desativados.",
  otp_expired: "O link expirou. Peça um novo link de acesso.",
};

export const GENERIC_AUTH_ERROR = "Não foi possível concluir. Tente novamente em instantes.";
export const OFFLINE_AUTH_ERROR = "Sem conexão com a internet. Verifique o sinal e tente novamente.";
export const CONFIG_AUTH_ERROR = "O app ainda não está configurado para login. Avise a equipe ARISBA.";

function readString(source: unknown, key: string): string | undefined {
  if (typeof source !== "object" || source === null) return undefined;
  const value = (source as Record<string, unknown>)[key];
  return typeof value === "string" ? value : undefined;
}

/** Converte um erro do Supabase Auth (ou de rede) em mensagem amigável. */
export function authErrorMessage(error: unknown): string {
  const code = readString(error, "code");
  if (code && MESSAGES_BY_CODE[code]) return MESSAGES_BY_CODE[code];

  const name = readString(error, "name");
  if (name === "SupabaseConfigError") return CONFIG_AUTH_ERROR;
  if (name === "AuthRetryableFetchError" || (error instanceof TypeError && /fetch/i.test(error.message))) {
    return OFFLINE_AUTH_ERROR;
  }
  return GENERIC_AUTH_ERROR;
}

/** Mensagem para o parâmetro `?error=` da tela de login. */
export function loginErrorFromQuery(code: string | null | undefined): string | null {
  if (code === "auth_callback") return "O link de acesso é inválido ou expirou. Peça um novo link ou entre com senha.";
  if (code === "config") return CONFIG_AUTH_ERROR;
  return null;
}
