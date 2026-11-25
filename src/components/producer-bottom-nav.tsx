"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

type NavItem =
  | { kind: "link"; href: string; label: string; icon: ReactNode }
  | { kind: "soon"; label: string; icon: ReactNode };

const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

const ITEMS: NavItem[] = [
  {
    kind: "link",
    href: "/inicio",
    label: "Início",
    icon: <path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" {...stroke} />,
  },
  {
    kind: "link",
    href: "/guia",
    label: "Guia",
    icon: <path d="M5 4h10l4 4v12H5zM15 4v4h4M8 12h8M8 16h6" {...stroke} />,
  },
  {
    kind: "link",
    href: "/prazos",
    label: "Prazos",
    icon: <path d="M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" {...stroke} />,
  },
  {
    kind: "link",
    href: "/agenda",
    label: "Agenda",
    icon: <path d="M4 6h16v14H4zM4 10h16M9 3v4M15 3v4" {...stroke} />,
  },
  {
    kind: "soon",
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
      className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-neutral-300 bg-white pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="mx-auto grid max-w-md grid-cols-5">
        {ITEMS.map((item) => {
          const icon = (
            <svg viewBox="0 0 24 24" aria-hidden="true" className="h-6 w-6">
              {item.icon}
            </svg>
          );

          if (item.kind === "soon") {
            return (
              <li key={item.label}>
                <span
                  aria-disabled="true"
                  title="Em breve"
                  className="flex min-h-16 cursor-not-allowed flex-col items-center justify-center gap-0.5 px-1 text-neutral-500"
                >
                  {icon}
                  <span className="text-[11px] font-semibold leading-tight">{item.label}</span>
                  <span className="text-[10px] leading-tight">em breve</span>
                </span>
              </li>
            );
          }

          const active = pathname === item.href;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-16 flex-col items-center justify-center gap-0.5 border-t-4 px-1 focus:outline-none focus-visible:ring-4 focus-visible:ring-green-900/40 ${
                  active ? "border-green-900 font-bold text-green-950" : "border-transparent text-neutral-900"
                }`}
              >
                {icon}
                <span className="text-xs font-semibold leading-tight">{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
