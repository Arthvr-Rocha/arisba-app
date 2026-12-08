import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { MotionProvider } from "@/components/motion-ui";
import { OfflineBanner } from "@/components/offline-banner";
import { PwaRegister } from "@/components/pwa-register";
import { THEME_COLOR } from "./manifest";
import "./globals.css";

export const metadata: Metadata = {
  title: "ARISBA Campo Limpo",
  description: "Devolução de embalagens vazias de defensivos agrícolas — ARISBA",
  applicationName: "ARISBA Campo Limpo",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "ARISBA" },
  formatDetection: { telephone: false },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: THEME_COLOR,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="min-h-dvh bg-surface text-neutral-950 antialiased">
        <OfflineBanner />
        <MotionProvider>{children}</MotionProvider>
        <PwaRegister />
      </body>
    </html>
  );
}
