/*
 * Service Worker do App ARISBA — enxuto e auditável (sem bibliotecas).
 *
 * Regras:
 * - Só intercepta GET da própria origem. Supabase e outras origens passam direto.
 * - Nunca intercepta nem guarda /auth/*, e nunca guarda redirects (3xx).
 * - Só guarda páginas PÚBLICAS (/guia, /offline). Páginas autenticadas não vão
 *   para o Cache Storage: dados do produtor offline ficam no IndexedDB.
 * - /_next/static/* e /icons/*: cache-first (arquivos com hash/imutáveis).
 * - Navegação para /guia e /offline: stale-while-revalidate.
 * - Demais navegações: network-first; sem rede → página em cache ou /offline.
 *
 * Ao mudar este arquivo de forma incompatível, suba CACHE_VERSION.
 */

const CACHE_VERSION = "v1";
const STATIC_CACHE = `arisba-static-${CACHE_VERSION}`;

const PUBLIC_PAGES = ["/guia", "/offline"];
const PRECACHE_URLS = [
  ...PUBLIC_PAGES,
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-512-maskable.png",
  "/icons/apple-touch-icon.png",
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

async function precache() {
  const cache = await caches.open(STATIC_CACHE);
  await Promise.all(
    PRECACHE_URLS.map(async (url) => {
      const response = await fetch(url, { cache: "reload", credentials: "same-origin" });
      if (!isCacheable(response)) throw new Error(`Precache falhou: ${url} (${response.status})`);

      if (PUBLIC_PAGES.includes(url)) {
        const html = await response.clone().text();
        const assets = extractStaticAssets(html);
        await Promise.all(
          assets.map(async (asset) => {
            const assetResponse = await fetch(asset, { credentials: "same-origin" });
            if (isCacheable(assetResponse)) await cache.put(asset, assetResponse);
          }),
        );
      }
      await cache.put(url, response);
    }),
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith("arisba-") && name !== STATIC_CACHE)
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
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

async function networkFirstNavigation(request) {
  try {
    const response = await fetch(request);
    return await cleanResponse(response);
  } catch {
    const url = new URL(request.url);
    const cached = await caches.match(url.pathname);
    if (cached) return cached;
    return (await caches.match(OFFLINE_URL)) ?? Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // Supabase/terceiros: sem interceptação
  if (url.pathname === "/auth" || url.pathname.startsWith("/auth/")) return;
  if (url.pathname === "/sw.js") return;

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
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

  event.respondWith(networkFirstNavigation(request));
});
