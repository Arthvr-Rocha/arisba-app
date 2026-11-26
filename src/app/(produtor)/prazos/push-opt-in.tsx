"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useOnlineStatus } from "@/lib/offline/use-online-status";
import { createBrowserPushDeps } from "@/lib/push/browser-push";
import {
  PUSH_MESSAGES,
  disablePushOnDevice,
  enablePushOnDevice,
  getDeviceSubscription,
  refreshDeviceSubscription,
  type PushDeviceDeps,
} from "@/lib/push/push-device";
import { readPushEnvironment, resolvePushAvailability, type PushAvailability } from "@/lib/push/push-support";
import { readVapidPublicKey } from "@/lib/push/vapid-public-key";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type ViewState = "checking" | Exclude<PushAvailability, "ready"> | "available" | "subscribed";

const VAPID_PUBLIC_KEY = readVapidPublicKey();

function Panel({ tone = "neutral", children }: { tone?: "neutral" | "active" | "warning"; children: ReactNode }) {
  const toneClass = {
    neutral: "border-neutral-300 bg-white",
    active: "border-green-800 bg-green-50",
    warning: "border-amber-600 bg-amber-50",
  }[tone];
  return (
    <section id="avisos" aria-labelledby="push-opt-in-title" className={`flex flex-col gap-3 rounded-xl border-2 p-4 ${toneClass}`}>
      <h2 id="push-opt-in-title" className="flex items-center gap-2 text-xl font-bold text-neutral-950">
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-7 w-7 shrink-0 text-green-900">
          <path
            d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        Avisos no celular
      </h2>
      {children}
    </section>
  );
}

const buttonBase =
  "min-h-12 w-full rounded-lg px-4 text-lg font-bold focus:outline-none focus:ring-4 disabled:cursor-not-allowed disabled:opacity-60";

/**
 * Opt-in de Web Push. Nunca pede permissão sozinho: só depois de um clique.
 * Estados: iPhone fora da Tela de Início, sem suporte/sem chave, bloqueado,
 * disponível e ativo.
 */
export function PushOptIn() {
  const online = useOnlineStatus();
  const [view, setView] = useState<ViewState>("checking");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const depsRef = useRef<PushDeviceDeps | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function check() {
      const availability = resolvePushAvailability(readPushEnvironment(), VAPID_PUBLIC_KEY);
      if (availability !== "ready" || !VAPID_PUBLIC_KEY) {
        setView(availability === "ready" ? "not_configured" : availability);
        return;
      }
      let deps: PushDeviceDeps;
      try {
        deps = createBrowserPushDeps(createSupabaseBrowserClient());
      } catch {
        setView("not_configured");
        return;
      }
      depsRef.current = deps;
      const subscription = await getDeviceSubscription(deps, VAPID_PUBLIC_KEY);
      if (cancelled) return;
      setView(subscription ? "subscribed" : "available");
      // Celular compartilhado: a inscrição deste aparelho passa a ser de quem está logado.
      if (subscription) void refreshDeviceSubscription(deps, VAPID_PUBLIC_KEY);
    }

    check().catch(() => {
      if (!cancelled) setView("unsupported");
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleEnable() {
    const deps = depsRef.current;
    if (!deps || !VAPID_PUBLIC_KEY || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const result = await enablePushOnDevice(deps, VAPID_PUBLIC_KEY);
      if (result.ok) {
        setView("subscribed");
      } else if (result.reason === "denied") {
        setView("denied");
      } else {
        setMessage(PUSH_MESSAGES[result.reason]);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleDisable() {
    const deps = depsRef.current;
    if (!deps || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      await disablePushOnDevice(deps);
      setView("available");
    } catch {
      setMessage("Não foi possível desativar agora. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  if (view === "checking") return null;

  if (view === "not_configured" || view === "unsupported") {
    return (
      <Panel>
        <p className="text-base text-neutral-800">
          {view === "not_configured"
            ? "Os avisos no celular ainda não estão disponíveis."
            : "Este navegador não recebe avisos no celular."}{" "}
          Os prazos continuam aparecendo aqui e na tela Início.
        </p>
      </Panel>
    );
  }

  if (view === "ios_needs_install") {
    return (
      <Panel tone="warning">
        <p className="text-base font-semibold text-neutral-950">
          No iPhone: toque em Compartilhar no Safari e escolha “Adicionar à Tela de Início” para poder ativar os avisos de
          vencimento.
        </p>
        <ol className="flex list-decimal flex-col gap-1 pl-6 text-base text-neutral-900">
          <li>Abra este app no Safari.</li>
          <li>
            Toque em <strong>Compartilhar</strong> (quadrado com uma seta para cima).
          </li>
          <li>
            Escolha <strong>Adicionar à Tela de Início</strong> e confirme em <strong>Adicionar</strong>.
          </li>
          <li>Abra o app pelo novo ícone da ARISBA e volte a esta tela para ativar os avisos.</li>
        </ol>
      </Panel>
    );
  }

  if (view === "denied") {
    return (
      <Panel tone="warning">
        <p className="text-base font-semibold text-neutral-950">Os avisos estão bloqueados neste navegador.</p>
        <ul className="flex list-disc flex-col gap-1 pl-6 text-base text-neutral-900">
          <li>
            <strong>Android (Chrome):</strong> toque no cadeado ao lado do endereço → Permissões → Notificações →
            Permitir.
          </li>
          <li>
            <strong>iPhone:</strong> Ajustes → Notificações → ARISBA → ative “Permitir Notificações”.
          </li>
        </ul>
        <p className="text-base text-neutral-900">Depois, volte e recarregue esta tela.</p>
      </Panel>
    );
  }

  if (view === "subscribed") {
    return (
      <Panel tone="active">
        <p role="status" className="text-lg font-bold text-green-950">
          Avisos ativos neste celular (90, 60, 30 e 7 dias)
        </p>
        <button
          type="button"
          onClick={() => void handleDisable()}
          disabled={busy}
          className={`${buttonBase} border-2 border-neutral-800 bg-white text-neutral-950 hover:bg-neutral-100 focus:ring-neutral-800/30`}
        >
          {busy ? "Desativando…" : "Desativar avisos"}
        </button>
        {message && (
          <p role="alert" className="text-base font-semibold text-red-800">
            {message}
          </p>
        )}
      </Panel>
    );
  }

  return (
    <Panel>
      <p className="text-base text-neutral-900">
        Receba um aviso no celular 90, 60, 30 e 7 dias antes do vencimento de cada nota, mesmo com o app fechado.
      </p>
      <button
        type="button"
        onClick={() => void handleEnable()}
        disabled={busy || !online}
        className={`${buttonBase} bg-green-800 text-white hover:bg-green-900 focus:ring-green-800/40`}
      >
        {busy ? "Ativando…" : "Ativar avisos de vencimento neste celular"}
      </button>
      {!online && <p className="text-base text-neutral-800">{PUSH_MESSAGES.offline}</p>}
      {message && (
        <p role="alert" className="text-base font-semibold text-red-800">
          {message}
        </p>
      )}
    </Panel>
  );
}
