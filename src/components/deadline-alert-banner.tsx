"use client";

import { useEffect, useState } from "react";
import { todayInBahia } from "@/domain/deadlines";
import { alertBannerText, summarizeDeadlineAlerts, type DeadlineAlertSummary } from "@/lib/nfe/alert-summary";
import { listLocalNfeRecords } from "@/lib/offline/db";
import { createSupabaseNfeRepository } from "@/lib/offline/nfe-repository";
import { resolveOfflineUserId } from "@/lib/offline/session-user";
import { NfeSyncService } from "@/lib/offline/sync";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

/**
 * Lê as notas do IndexedDB (funciona sem internet) e, com rede, traz as
 * atualizações do servidor antes de recalcular. Sem nota crítica → `null`.
 */
function useDeadlineAlertSummary(): DeadlineAlertSummary | null {
  const [summary, setSummary] = useState<DeadlineAlertSummary | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      let supabase: ReturnType<typeof createSupabaseBrowserClient> | null = null;
      try {
        supabase = createSupabaseBrowserClient();
      } catch {
        supabase = null; // sem configuração: segue só com os dados do aparelho
      }

      const userId = await resolveOfflineUserId(async () => {
        if (!supabase) return null;
        const { data } = await supabase.auth.getSession();
        return data.session?.user.id ?? null;
      });
      if (!userId || cancelled) return;

      const refresh = async () => {
        const records = await listLocalNfeRecords(userId);
        if (!cancelled) setSummary(summarizeDeadlineAlerts(records, todayInBahia()));
      };

      await refresh();
      if (supabase && navigator.onLine) {
        const report = await new NfeSyncService(createSupabaseNfeRepository(supabase)).pullNfeRecords(userId);
        if (report.ok) await refresh();
      }
    }

    load().catch(() => {
      // Banner é informativo: qualquer falha simplesmente não mostra nada.
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return summary;
}

const linkClass =
  "flex min-h-12 items-center justify-center rounded-lg px-4 text-base font-bold focus:outline-none focus-visible:ring-4";

/**
 * Banner de alto contraste para notas vencidas ou vencendo em até 30 dias.
 * Usa <a> (navegação completa) para o Service Worker responder do cache offline.
 */
export function DeadlineAlertBanner() {
  const summary = useDeadlineAlertSummary();
  if (!summary) return null;

  const { title, detail, extra } = alertBannerText(summary);
  const overdue = summary.overdue > 0;

  return (
    <section
      role="alert"
      aria-labelledby="deadline-alert-title"
      className={`flex flex-col gap-3 rounded-xl border-4 p-4 ${
        overdue ? "border-red-800 bg-red-50" : "border-red-700 bg-orange-50"
      }`}
    >
      <div className="flex items-start gap-3">
        <svg viewBox="0 0 24 24" aria-hidden="true" className="mt-0.5 h-9 w-9 shrink-0 text-red-800">
          <path
            d="M12 3L2 20h20zM12 10v4M12 17v.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <div className="flex flex-col gap-1">
          <h2 id="deadline-alert-title" className="text-xl font-bold leading-snug text-red-950">
            {title}
          </h2>
          <p className="text-base font-semibold text-neutral-950">{detail}</p>
          {extra && <p className="text-base text-neutral-900">{extra}</p>}
          <p className="text-base text-neutral-900">
            {overdue
              ? "Entregue as embalagens o quanto antes e guarde o comprovante para a fiscalização."
              : "Agende a entrega das embalagens antes do vencimento."}
          </p>
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <a href="/prazos" className={`${linkClass} bg-red-800 text-white hover:bg-red-900 focus-visible:ring-red-800/40`}>
          Ver notas em Prazos
        </a>
        <a
          href="/agenda"
          className={`${linkClass} border-2 border-red-800 bg-white text-red-950 hover:bg-red-100 focus-visible:ring-red-800/40`}
        >
          Agendar devolução
        </a>
      </div>
    </section>
  );
}
