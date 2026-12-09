"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { todayInBahia } from "@/domain/deadlines";
import { nextAppointmentWithinDays } from "@/lib/agenda/agenda-view";
import { listLocalAppointments } from "@/lib/offline/db";
import { resolveOfflineUserId } from "@/lib/offline/session-user";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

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

/**
 * Dias até o Agendamento ativo mais próximo (até 7), lido só do IndexedDB:
 * funciona sem internet e não faz consulta ao servidor. Sem sessão → `null`.
 */
function useSoonAppointmentDays(): number | null {
  const [days, setDays] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      let supabase: ReturnType<typeof createSupabaseBrowserClient> | null = null;
      try {
        supabase = createSupabaseBrowserClient();
      } catch {
        supabase = null;
      }
      const userId = await resolveOfflineUserId(async () => {
        if (!supabase) return null;
        const { data } = await supabase.auth.getSession();
        return data.session?.user.id ?? null;
      });
      if (!userId || cancelled) return;
      const appointments = await listLocalAppointments(userId);
      if (!cancelled) setDays(nextAppointmentWithinDays(appointments, todayInBahia()));
    }
    load().catch(() => {
      // Aviso é só informativo: qualquer falha simplesmente não mostra o ponto.
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return days;
}

function soonAppointmentText(days: number): string {
  if (days === 0) return "entrega agendada para hoje";
  if (days === 1) return "entrega agendada para amanhã";
  return `entrega agendada em ${days} dias`;
}

/** Barra inferior do produtor (mobile-first, alvos >= 48px, área segura do iPhone). */
export function ProducerBottomNav() {
  const pathname = usePathname();
  const soonDays = useSoonAppointmentDays();

  return (
    <nav
      aria-label="Navegação principal"
      className="fixed inset-x-0 bottom-0 z-40 rounded-t-3xl bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-1px_0_rgb(19_26_21/0.06),0_-10px_30px_-18px_rgb(19_26_21/0.35)]"
    >
      <ul className="mx-auto grid max-w-md grid-cols-5 px-1 pt-1">
        {ITEMS.map((item) => {
          const active = pathname === item.href;
          const badge = item.href === "/agenda" && soonDays !== null;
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
                  {badge && (
                    <span className="absolute right-2 top-0 h-3 w-3 rounded-full bg-green-600 ring-2 ring-white" />
                  )}
                </span>
                <span className="text-[11px] font-semibold leading-tight">{item.label}</span>
                {badge && soonDays !== null && <span className="sr-only">({soonAppointmentText(soonDays)})</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
