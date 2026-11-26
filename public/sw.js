/*
 * Service Worker do App ARISBA — enxuto e auditável (sem bibliotecas).
 *
 * Regras:
 * - Só intercepta GET da própria origem. Supabase e outras origens passam direto.
 * - Nunca intercepta nem guarda /auth/*, e nunca guarda redirects (3xx).
 * - Cache estático (arisba-static-*): páginas PÚBLICAS (/guia, /offline),
 *   manifest, ícones, logo (/brand/*) e /_next/static/*.
 * - Cache de cascas (arisba-shell-*): páginas autenticadas cujo HTML NÃO tem
 *   dados pessoais (/prazos, /agenda, /comprovantes). Os dados vêm do IndexedDB.
 *   Apagado no logout via mensagem CLEAR_USER_CACHES.
 * - /_next/static/*, /icons/* e /brand/*: cache-first (mudou o arquivo? suba CACHE_VERSION).
 * - Navegação para /guia e /offline: stale-while-revalidate.
 * - Navegação para cascas (/prazos, /agenda, /comprovantes): network-first, só 200 sem redirect.
 * - Demais navegações: network-first sem guardar; sem rede → /offline.
 *
 * Versão por build: o app registra `/sw.js?build=<id>` (id único por `next build`).
 * Cada deploy reinstala o SW: o precache baixa de novo /guia e /offline e as
 * cascas de builds anteriores são apagadas (HTML antigo + JS antigo poderia,
 * por exemplo, abrir o IndexedDB numa versão já ultrapassada).
 *
 * Push (D09): `push` exibe a notificação do payload `{ title, body, url, tag }`
 * e `notificationclick` abre/foca o app apenas em caminhos internos (padrão /prazos).
 *
 * Ao mudar este arquivo de forma incompatível, suba CACHE_VERSION.
 */

// v3: ícones trocados pela folha da marca + logo em /brand/.
const CACHE_VERSION = "v3";
const BUILD_ID = new URL(self.location.href).searchParams.get("build") || "sem-build";
const STATIC_CACHE = `arisba-static-${CACHE_VERSION}`;
const SHELL_CACHE = `arisba-shell-${CACHE_VERSION}-${BUILD_ID}`;
const SHELL_CACHE_PREFIX = "arisba-shell-";

const PUBLIC_PAGES = ["/guia", "/offline"];
/** Páginas autenticadas sem PII no HTML (lista explícita, revisar a cada nova tela). */
const SHELL_PAGES = ["/prazos", "/agenda", "/comprovantes"];
const PRECACHE_URLS = [
  ...PUBLIC_PAGES,
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-512-maskable.png",
  "/icons/apple-touch-icon.png",
  "/brand/arisba-logo.png",
];
const OFFLINE_URL = "/offline";

/** Resposta segura para guardar: 200, mesma origem, sem redirect. */
function isCacheable(response) {
  return Boolean(response) && response.ok && response.type === "basic" && !response.redirected;
}

/**
 * Safari (iOS) recusa navegação respondida pelo SW com `redirected: true`.
 * Recria a resposta "limpa" quando necessário.
 */
async function cleanResponse(response) {
  if (!response.redirected) return response;
  const body = await response.blob();
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}

/** Extrai /_next/static/* do HTML para o JS/CSS da página funcionar offline. */
function extractStaticAssets(html) {
  const assets = new Set();
  for (const match of html.matchAll(/\/_next\/static\/[^"'\s)<>\\]+/g)) assets.add(match[0]);
  return [...assets];
}

/** Guarda os chunks referenciados por um HTML (melhor esforço). */
async function cachePageAssets(html) {
  const cache = await caches.open(STATIC_CACHE);
  await Promise.all(
    extractStaticAssets(html).map(async (asset) => {
      if (await cache.match(asset)) return;
      const response = await fetch(asset, { credentials: "same-origin" });
      if (isCacheable(response)) await cache.put(asset, response);
    }),
  );
}

async function precache() {
  const cache = await caches.open(STATIC_CACHE);
  await Promise.all(
    PRECACHE_URLS.map(async (url) => {
      const response = await fetch(url, { cache: "reload", credentials: "same-origin" });
      if (!isCacheable(response)) throw new Error(`Precache falhou: ${url} (${response.status})`);
      if (PUBLIC_PAGES.includes(url)) await cachePageAssets(await response.clone().text());
      await cache.put(url, response);
    }),
  );
}

/** Busca e guarda a casca (somente 200 sem redirect: sessão válida e perfil completo). */
async function cacheShell(path) {
  if (!SHELL_PAGES.includes(path)) return;
  const response = await fetch(path, { credentials: "same-origin", cache: "no-store" });
  if (!isCacheable(response)) return;
  await cachePageAssets(await response.clone().text());
  const cache = await caches.open(SHELL_CACHE);
  await cache.put(path, response);
}

async function clearUserCaches() {
  const names = await caches.keys();
  await Promise.all(names.filter((name) => name.startsWith(SHELL_CACHE_PREFIX)).map((name) => caches.delete(name)));
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([STATIC_CACHE, SHELL_CACHE]);
      const names = await caches.keys();
      await Promise.all(
        names.filter((name) => name.startsWith("arisba-") && !keep.has(name)).map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || typeof data !== "object") return;

  if (data.type === "CLEAR_USER_CACHES") {
    event.waitUntil(clearUserCaches());
    return;
  }
  if (data.type === "CACHE_SHELL" && typeof data.path === "string") {
    event.waitUntil(cacheShell(data.path).catch(() => undefined));
  }
});

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (isCacheable(response)) {
    const cache = await caches.open(STATIC_CACHE);
    await cache.put(request, response.clone());
  }
  return response;
}

async function staleWhileRevalidate(event, cacheKey) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(cacheKey);

  const network = fetch(event.request)
    .then(async (response) => {
      if (isCacheable(response)) await cache.put(cacheKey, response.clone());
      return response;
    })
    .catch(() => null);

  if (cached) {
    event.waitUntil(network);
    return cached;
  }
  const fresh = await network;
  if (fresh) return cleanResponse(fresh);
  return (await cache.match(OFFLINE_URL)) ?? Response.error();
}

async function offlineFallback(pathname) {
  if (SHELL_PAGES.includes(pathname)) {
    const shell = await (await caches.open(SHELL_CACHE)).match(pathname);
    if (shell) return shell;
  }
  return (await caches.match(OFFLINE_URL)) ?? Response.error();
}

async function networkFirstNavigation(event, pathname) {
  try {
    const response = await fetch(event.request);
    if (SHELL_PAGES.includes(pathname) && isCacheable(response)) {
      const copy = response.clone();
      event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.put(pathname, copy)));
    }
    return await cleanResponse(response);
  } catch {
    return offlineFallback(pathname);
  }
}

// -----------------------------------------------------------------------------
// Web Push (D09): avisos de vencimento 90/60/30/7 dias.
// -----------------------------------------------------------------------------
const DEFAULT_NOTIFICATION = {
  title: "Prazo de devolução — ARISBA",
  body: "Você tem nota fiscal com prazo de devolução chegando. Toque para ver.",
  url: "/prazos",
  tag: "arisba-prazos",
};

/** Só caminhos internos (mesma origem); qualquer outra coisa vira /prazos. */
function safeInternalPath(value) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return DEFAULT_NOTIFICATION.url;
  }
  try {
    const url = new URL(value, self.location.origin);
    if (url.origin !== self.location.origin) return DEFAULT_NOTIFICATION.url;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return DEFAULT_NOTIFICATION.url;
  }
}

/** Caminho + query (sem hash) de uma URL absoluta ou de um caminho interno. */
function pathAndSearch(value) {
  const url = new URL(value, self.location.origin);
  return `${url.pathname}${url.search}`;
}

/** Foca a janela; `false` se o navegador recusar (aba em segundo plano, cliente não controlado). */
async function focusClient(client) {
  try {
    await client.focus();
    return true;
  } catch {
    return false;
  }
}

function shortText(value, fallback, max) {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, max) : fallback;
}

/** Payload JSON `{ title, body, url, tag }`; texto puro vira o corpo; vazio usa o padrão. */
function parsePushPayload(data) {
  if (!data) return { ...DEFAULT_NOTIFICATION };
  let parsed = null;
  try {
    parsed = data.json();
  } catch {
    parsed = { body: data.text() };
  }
  if (!parsed || typeof parsed !== "object") parsed = {};
  return {
    title: shortText(parsed.title, DEFAULT_NOTIFICATION.title, 80),
    body: shortText(parsed.body, DEFAULT_NOTIFICATION.body, 240),
    url: safeInternalPath(parsed.url),
    tag: shortText(parsed.tag, DEFAULT_NOTIFICATION.tag, 64),
  };
}

self.addEventListener("push", (event) => {
  // userVisibleOnly: todo push precisa exibir notificação (o Safari revoga se não exibir).
  const payload = parsePushPayload(event.data);
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: payload.tag,
      lang: "pt-BR",
      data: { url: payload.url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = safeInternalPath(event.notification.data && event.notification.data.url);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const existing = windows.find((client) => new URL(client.url).origin === self.location.origin);
      if (existing && (await focusClient(existing))) {
        // Já na tela de destino: só foca, sem recarregar (não perde formulário em preenchimento).
        if (pathAndSearch(existing.url) === pathAndSearch(target)) return;
        if ("navigate" in existing) {
          const navigated = await existing.navigate(target).catch(() => null);
          if (navigated) return;
        }
      }
      // Sem janela, foco recusado ou navegação indisponível: abre uma janela nova.
      await self.clients.openWindow(target);
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // Supabase/terceiros: sem interceptação
  if (url.pathname === "/auth" || url.pathname.startsWith("/auth/")) return;
  if (url.pathname === "/sw.js") return;

  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname.startsWith("/brand/")
  ) {
    event.respondWith(cacheFirst(request));
    return;
  }

  if (url.pathname === "/manifest.webmanifest") {
    event.respondWith(staleWhileRevalidate(event, url.pathname));
    return;
  }

  if (request.mode !== "navigate") return; // RSC/fetch de dados: rede normal

  if (PUBLIC_PAGES.includes(url.pathname)) {
    event.respondWith(staleWhileRevalidate(event, url.pathname));
    return;
  }

  event.respondWith(networkFirstNavigation(event, url.pathname));
});
