import type { NextConfig } from "next";

/**
 * Id único por build. O app registra o Service Worker como `/sw.js?build=<id>`:
 * cada deploy reinstala o SW, que descarta cascas antigas (HTML + JS de outra
 * versão) e baixa de novo as páginas públicas. Guardado em process.env para
 * todas as avaliações deste arquivo no mesmo build (e workers filhos) usarem o
 * mesmo valor.
 */
process.env.ARISBA_BUILD_ID ??=
  process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) ?? `local-${Date.now().toString(36)}`;
const BUILD_ID = process.env.ARISBA_BUILD_ID;

const nextConfig: NextConfig = {
  reactStrictMode: true,
  generateBuildId: async () => BUILD_ID,
  env: {
    NEXT_PUBLIC_APP_BUILD_ID: BUILD_ID,
  },
  async headers() {
    return [
      {
        // O navegador precisa sempre buscar a versão nova do Service Worker.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
};

export default nextConfig;
