"use client";

import { ListSkeleton } from "@/components/list-skeleton";
import { RevealItem, RevealList } from "@/components/motion-ui";
import { useEffect, useRef, useState } from "react";
import { useConfirmDialog } from "@/components/confirm-dialog";
import { FIXED_UNIT } from "@/lib/agenda/fixed-unit";
import type { LocalReceipt, LocalReturnReceipt } from "@/lib/offline/db";
import { requestShellCache } from "@/lib/offline/session-user";
import { walletEntries } from "@/lib/receipts/return-receipt-view";
import { ReceiptCard } from "./receipt-card";
import { ReturnReceiptCard } from "./return-receipt-card";
import { ReturnReceiptDocument } from "@/components/return-receipt-document";
import { ReceiptForm } from "./receipt-form";
import { ReceiptViewer } from "./receipt-viewer";
import { useReceipts } from "./use-receipts";

interface ViewerState {
  receipt: LocalReceipt;
  url: string;
  mimeType: string;
  fromDevice: boolean;
}

export function ComprovantesView() {
  const { state, refresh, createReceipt, openReceipt, saveToDevice, deleteReceipt } = useReceipts();
  const { confirm, dialog } = useConfirmDialog();
  const [formOpen, setFormOpen] = useState(false);
  const [viewer, setViewer] = useState<ViewerState | null>(null);
  const [openDocument, setOpenDocument] = useState<LocalReturnReceipt | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const viewerUrlRef = useRef<string | null>(null);

  useEffect(() => {
    requestShellCache("/comprovantes");
    // Garante que nenhum Object URL fique vivo ao sair da tela.
    return () => {
      if (viewerUrlRef.current) URL.revokeObjectURL(viewerUrlRef.current);
    };
  }, []);

  const appointmentsById = new Map(state.appointments.map((appointment) => [appointment.id, appointment]));

  function closeViewer() {
    if (viewerUrlRef.current) URL.revokeObjectURL(viewerUrlRef.current);
    viewerUrlRef.current = null;
    setViewer(null);
  }

  async function handleView(receipt: LocalReceipt) {
    setBusyId(receipt.id);
    setNotice(null);
    try {
      const result = await openReceipt(receipt.id);
      if (!result.ok) {
        setNotice({ kind: "error", text: result.message });
        return;
      }
      const url = URL.createObjectURL(result.data.blob);
      viewerUrlRef.current = url;
      setViewer({ receipt, url, mimeType: result.data.mimeType, fromDevice: result.data.fromDevice });
    } finally {
      setBusyId(null);
    }
  }

  async function handleSave(receipt: LocalReceipt) {
    setBusyId(receipt.id);
    setNotice(null);
    try {
      const result = await saveToDevice(receipt.id);
      setNotice(
        result.ok
          ? { kind: "success", text: "Comprovante salvo no aparelho. Agora abre mesmo sem internet." }
          : { kind: "error", text: result.message },
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(receipt: LocalReceipt) {
    const confirmed = await confirm({
      title: "Excluir este comprovante?",
      message:
        "O arquivo será apagado do aparelho e do servidor. Guarde o comprovante por pelo menos 1 ano para apresentar aos órgãos de fiscalização.",
      confirmLabel: "Excluir comprovante",
      tone: "danger",
    });
    if (!confirmed) return;
    setBusyId(receipt.id);
    try {
      const result = await deleteReceipt(receipt.id);
      setNotice(result.ok ? { kind: "success", text: "Comprovante excluído." } : { kind: "error", text: result.message });
    } finally {
      setBusyId(null);
    }
  }

  if (state.phase === "signed_out") {
    return (
      <p className="rounded-lg border-2 border-neutral-400 bg-white p-4 text-lg text-neutral-950">
        Sua sessão terminou.{" "}
        <a href="/login?next=%2Fcomprovantes" className="font-semibold underline">
          Entre novamente
        </a>{" "}
        para ver seus comprovantes.
      </p>
    );
  }

  if (state.phase === "unavailable") {
    return (
      <p role="alert" className="rounded-lg border-2 border-red-700 bg-red-50 p-4 text-lg text-red-900">
        Não foi possível abrir os comprovantes neste aparelho. Atualize a página ou fale com a ARISBA.
      </p>
    );
  }

  if (formOpen) {
    return (
      <ReceiptForm
        today={state.today}
        appointments={state.appointments}
        fixedUnitName={FIXED_UNIT.name}
        onSubmit={createReceipt}
        onDone={() => {
          setFormOpen(false);
          setNotice({ kind: "success", text: "Comprovante guardado e salvo no aparelho (abre sem internet)." });
        }}
        onCancel={() => setFormOpen(false)}
      />
    );
  }

  const entries = walletEntries(state.returnReceipts, state.receipts);
  const savedCount =
    state.returnReceipts.length + state.receipts.filter((receipt) => state.cachedIds.has(receipt.id)).length;

  return (
    <div className="flex flex-col gap-4">
      {state.showingCached && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-amber-600 bg-amber-50 p-3">
          <p className="text-base font-semibold text-neutral-950">Mostrando os comprovantes salvos no aparelho.</p>
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={state.refreshing}
            className="min-h-12 rounded-lg border-2 border-neutral-900 px-4 text-base font-semibold text-neutral-950 focus:outline-none focus:ring-4 focus:ring-neutral-900/30 disabled:opacity-60"
          >
            {state.refreshing ? "Atualizando…" : "Atualizar"}
          </button>
        </div>
      )}

      {notice && (
        <p
          role={notice.kind === "error" ? "alert" : "status"}
          className={`rounded-lg border-2 p-3 text-base ${
            notice.kind === "error" ? "border-red-700 bg-red-50 text-red-900" : "border-green-800 bg-green-50 text-green-950"
          }`}
        >
          {notice.text}
        </p>
      )}

      <button
        type="button"
        onClick={() => {
          setNotice(null);
          setFormOpen(true);
        }}
        disabled={state.phase !== "ready"}
        className="min-h-14 w-full rounded-xl bg-green-800 px-4 text-xl font-bold text-white hover:bg-green-900 focus:outline-none focus:ring-4 focus:ring-green-800/40 disabled:opacity-60"
      >
        + Guardar Comprovante
      </button>

      {state.phase === "loading" ? (
        <ListSkeleton label="Carregando seus comprovantes…" />
      ) : entries.length === 0 ? (
        <p className="rounded-lg border-2 border-dashed border-neutral-400 p-4 text-lg text-neutral-800">
          Nenhum comprovante ainda. Quando a ARISBA fizer o check-in da sua entrega, o comprovante aparece aqui sozinho.
          Entregou em outro lugar? Fotografe o comprovante e guarde aqui.
        </p>
      ) : (
        <>
          <p className="text-base font-semibold text-neutral-900">
            {savedCount} de {entries.length} salvos no aparelho para mostrar ao fiscal sem internet.
          </p>
          <RevealList className="flex flex-col gap-3">
            {entries.map((entry) => {
              if (entry.kind === "issued") {
                return (
                  <RevealItem key={`emitido-${entry.receipt.id}`}>
                    <ReturnReceiptCard
                      receipt={entry.receipt}
                      today={state.today}
                      onOpen={() => setOpenDocument(entry.receipt)}
                    />
                  </RevealItem>
                );
              }
              const receipt = entry.receipt;
              return (
                <RevealItem key={receipt.id}>
                  <ReceiptCard
                    receipt={receipt}
                    today={state.today}
                    savedOnDevice={state.cachedIds.has(receipt.id)}
                    appointment={receipt.appointment_id ? (appointmentsById.get(receipt.appointment_id) ?? null) : null}
                    fixedUnitName={FIXED_UNIT.name}
                    busy={busyId === receipt.id}
                    onView={() => void handleView(receipt)}
                    onSave={() => void handleSave(receipt)}
                    onDelete={() => void handleDelete(receipt)}
                  />
                </RevealItem>
              );
            })}
          </RevealList>
        </>
      )}

      {viewer && (
        <ReceiptViewer
          receipt={viewer.receipt}
          url={viewer.url}
          mimeType={viewer.mimeType}
          fromDevice={viewer.fromDevice}
          onClose={closeViewer}
        />
      )}
      {openDocument && (
        <ReturnReceiptDocument receipt={openDocument} today={state.today} onClose={() => setOpenDocument(null)} />
      )}
      {dialog}
    </div>
  );
}
