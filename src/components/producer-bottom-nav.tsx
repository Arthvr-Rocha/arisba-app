"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { motion } from "motion/react";

interface NavItem {
  href: string;
  label: string;
  icon: ReactNode;
}

const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

const ITEMS: readonly NavItem[] = [
  {
    href: "/inicio",
    label: "Início",
    icon: <path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" {...stroke} />,
  },
  {
    href: "/guia",
    label: "Guia",
    icon: <path d="M5 4h10l4 4v12H5zM15 4v4h4M8 12h8M8 16h6" {...stroke} />,
  },
  {
    href: "/prazos",
    label: "Prazos",
    icon: <path d="M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" {...stroke} />,
  },
  {
    href: "/agenda",
    label: "Agenda",
    icon: <path d="M4 6h16v14H4zM4 10h16M9 3v4M15 3v4" {...stroke} />,
  },
  {
    href: "/comprovantes",
    label: "Comprovantes",
    icon: <path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" {...stroke} />,
  },
];

/** Barra inferior do produtor (mobile-first, alvos >= 48px, área segura do iPhone). */
export function ProducerBottomNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Navegação principal"
      className="fixed inset-x-0 bottom-0 z-40 rounded-t-3xl bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-1px_0_rgb(19_26_21/0.06),0_-10px_30px_-18px_rgb(19_26_21/0.35)]"
    >
      <ul className="mx-auto grid max-w-md grid-cols-5 px-1 pt-1">
        {ITEMS.map((item) => {
          const active = pathname === item.href;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl px-1 focus:outline-none focus-visible:ring-4 focus-visible:ring-green-900/40 ${
                  active ? "font-bold text-green-950" : "text-neutral-900"
                }`}
              >
                {/* Indicador MD3: pílula verde atrás do ícone da aba ativa. */}
                <span aria-hidden="true" className={`relative grid h-8 w-14 place-items-center ${active ? "text-white" : ""}`}>
                  {active && (
                    <motion.span
                      className="absolute inset-0 rounded-full bg-green-800"
                      initial={{ scaleX: 0.4, opacity: 0 }}
                      animate={{ scaleX: 1, opacity: 1 }}
                      transition={{ type: "spring", bounce: 0, duration: 0.45 }}
                    />
                  )}
                  <svg viewBox="0 0 24 24" className="relative h-6 w-6">
                    {item.icon}
                  </svg>
                </span>
                <span className="text-[11px] font-semibold leading-tight">{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
