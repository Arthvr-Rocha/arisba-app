import type { MetadataRoute } from "next";

export const THEME_COLOR = "#14532d";
export const BACKGROUND_COLOR = "#f8fafc";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/inicio",
    name: "ARISBA Campo Limpo",
    short_name: "ARISBA",
    description: "Devolução de embalagens vazias de defensivos agrícolas — ARISBA (Sul da Bahia).",
    lang: "pt-BR",
    dir: "ltr",
    start_url: "/inicio",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: BACKGROUND_COLOR,
    theme_color: THEME_COLOR,
    categories: ["productivity", "utilities"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
