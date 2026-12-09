"use client";

import { ListSkeleton } from "@/components/list-skeleton";
import { RevealItem, RevealList } from "@/components/motion-ui";
import { useEffect, useState } from "react";
import { useConfirmDialog } from "@/components/confirm-dialog";
import { todayInBahia } from "@/domain/deadlines";
import { splitNfeRecords } from "@/lib/nfe/deadline-view";
import type { LocalNfeRecord } from "@/lib/offline/db";
import { requestShellCache } from "@/lib/offline/session-user";
import { NewNfeForm } from "./new-nfe-form";
import { NfeCard } from "./nfe-card";
import { useNfeSync } from "./use-nfe-sync";

type Tab = "pending" | "returned";

/**
 * Pede ao Service Worker para guardar a casca desta página (HTML sem dados
 * pessoais) e, com rede boa, já baixa o leitor de código para uso offline.
 */
function usePrepareOffline() {
  useEffect(() => {
    if (!navigator.onLine) return;
    requestShellCache("/prazos");

    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (connection?.saveData) return;
    const prefetch = () => {
      void import("@zxing/browser").catch(() => {});
      void import("@zxing/library").catch(() => {});
    };
    if ("requestIdleCallback" in window) {
      const handle = window.requestIdleCallback(prefetch, { timeout: 5000 });
      return () => window.cancelIdleCallback(handle);
    }
    const timer = setTimeout(prefetch, 3000);
    return () => clearTimeout(timer);
  }, []);
}

function SyncBar({
  pendingOperations,
  syncing,
  waitingNetwork,
  onSync,
}: {
  pendingOperations: number;
  syncing: boolean;
  waitingNetwork: boolean;
  onSync: () => void;
}) {
  let text = "Tudo salvo e sincronizado.";
  if (syncing) text = "Sincronizando…";
  else if (pendingOperations > 0) {
    text =
      pendingOperations === 1
        ? "1 alteração aguardando internet."
        : `${pendingOperations} alterações aguardando internet.`;
  }

  return (
    <div
      role="status"
      className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border-2 p-3 ${
        pendingOperations > 0 ? "border-amber-600 bg-amber-50" : "border-neutral-300 bg-white"
      }`}
    >
      <p className="text-base font-semibold text-neutral-950">{text}</p>
      {pendingOperations > 0 && !syncing && (
        <button
          type="button"
          onClick={onSync}
          className="min-h-12 rounded-lg border-2 border-neutral-900 px-4 text-base font-semibold text-neutral-950 hover:bg-white focus:outline-none focus:ring-4 focus:ring-neutral-900/30"
        >
          {waitingNetwork ? "Tentar de novo" : "Sincronizar agora"}
        </button>
      )}
    </div>
  );
}

export function PrazosView() {
  const { state, syncNow, createRecord, markReturned, removeRecord } = useNfeSync();
  const [tab, setTab] = useState<Tab>("pending");
  const [formOpen, setFormOpen] = useState(false);
  const { confirm, dialog } = useConfirmDialog();
  usePrepareOffline();

  const today = todayInBahia();
  const { pending, returned } = splitNfeRecords(state.records, today);
  const visible = tab === "pending" ? pending : returned;

  async function confirmReturned(record: LocalNfeRecord) {
    const confirmed = await confirm({
      title: "Marcar como devolvida?",
      message: "Confirme que as embalagens desta nota já foram entregues na ARISBA.",
      confirmLabel: "Sim, foram devolvidas",
    });
    if (confirmed) await markReturned(record.id);
  }

  async function confirmDelete(record: LocalNfeRecord) {
    const confirmed = await confirm({
      title: "Excluir esta nota?",
      message: "Ela sai do controle de prazos. Esta ação não pode ser desfeita.",
      confirmLabel: "Excluir nota",
      tone: "danger",
    });
    if (confirmed) await removeRecord(record.id);
  }

  if (state.phase === "signed_out") {
    return (
      <p className="rounded-lg border-2 border-neutral-400 bg-white p-4 text-lg text-neutral-950">
        Sua sessão terminou. <a href="/login?next=%2Fprazos" className="font-semibold underline">Entre novamente</a> para
        ver suas notas.
      </p>
    );
  }

  if (state.phase === "unavailable") {
    return (
      <p role="alert" className="rounded-lg border-2 border-red-700 bg-red-50 p-4 text-lg text-red-900">
        Não foi possível abrir os prazos neste aparelho. Atualize a página ou fale com a ARISBA.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <SyncBar
        pendingOperations={state.pendingOperations}
        syncing={state.syncing}
        waitingNetwork={state.waitingNetwork}
        onSync={() => void syncNow()}
      />

      {formOpen ? (
        <NewNfeForm
          today={today}
          onSubmit={createRecord}
          onDone={() => {
            setFormOpen(false);
            setTab("pending");
          }}
          onCancel={() => setFormOpen(false)}
        />
      ) : (
        <button
          type="button"
          onClick={() => setFormOpen(true)}
          disabled={state.phase !== "ready"}
          className="min-h-14 w-full rounded-xl bg-green-800 px-4 text-xl font-bold text-white hover:bg-green-900 focus:outline-none focus:ring-4 focus:ring-green-800/40 disabled:opacity-60"
        >
          + Nova Nota Fiscal
        </button>
      )}

      <div role="tablist" aria-label="Filtrar notas" className="grid grid-cols-2 gap-2">
        {(
          [
            ["pending", `Pendentes (${pending.length})`],
            ["returned", `Devolvidas (${returned.length})`],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={`min-h-12 rounded-lg border-2 px-3 text-base font-semibold ${
              tab === value ? "border-green-900 bg-green-900 text-white" : "border-neutral-700 bg-white text-neutral-950"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {state.phase === "loading" ? (
        <ListSkeleton label="Carregando suas notas…" />
      ) : visible.length === 0 ? (
        <p className="rounded-lg border-2 border-dashed border-neutral-400 p-4 text-lg text-neutral-800">
          {tab === "pending"
            ? "Nenhuma nota pendente. Cadastre a nota fiscal de compra para acompanhar o prazo de devolução."
            : "Nenhuma nota devolvida ainda."}
        </p>
      ) : (
        <RevealList className="flex flex-col gap-3">
          {visible.map((record) => (
            <RevealItem key={record.id}>
              <NfeCard
                record={record}
                today={today}
                onMarkReturned={(item) => void confirmReturned(item)}
                onDelete={(item) => void confirmDelete(item)}
              />
            </RevealItem>
          ))}
        </RevealList>
      )}
      {dialog}
    </div>
  );
}
