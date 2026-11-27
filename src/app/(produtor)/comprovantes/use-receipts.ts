"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CreateReceiptInput } from "@/domain/schemas";
import { listLocalAppointments, type LocalAppointment, type LocalReceipt, type LocalReturnReceipt } from "@/lib/offline/db";
import { resolveOfflineUserId } from "@/lib/offline/session-user";
import type { PreparedReceiptFile } from "@/lib/receipts/image-compression";
import { createSupabaseReceiptsRepository } from "@/lib/receipts/receipts-repository";
import { ReceiptsService, type OpenedReceipt, type ReceiptActionResult } from "@/lib/receipts/receipts-service";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export type ReceiptsPhase = "loading" | "ready" | "signed_out" | "unavailable";

export interface ReceiptsState {
  phase: ReceiptsPhase;
  today: string;
  receipts: LocalReceipt[];
  /** Comprovantes de Devolução emitidos pela ARISBA (do aparelho). */
  returnReceipts: LocalReturnReceipt[];
  /** Ids com o arquivo salvo no aparelho (abrem sem internet). */
  cachedIds: Set<string>;
  appointments: LocalAppointment[];
  refreshing: boolean;
  showingCached: boolean;
}

const NOT_READY = { ok: false as const, message: "Entre novamente para usar a carteira.", fieldErrors: {} };

function saveDataEnabled(): boolean {
  return Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);
}

/** Estado e ações da carteira: lê do IndexedDB e sincroniza com o Supabase quando há rede. */
export function useReceipts() {
  const [state, setState] = useState<ReceiptsState>({
    phase: "loading",
    today: "",
    receipts: [],
    returnReceipts: [],
    cachedIds: new Set(),
    appointments: [],
    refreshing: false,
    showingCached: false,
  });
  const contextRef = useRef<{ service: ReceiptsService; userId: string } | null>(null);

  const reload = useCallback(async () => {
    const context = contextRef.current;
    if (!context) return;
    const [receipts, returnReceipts, cachedIds, appointments] = await Promise.all([
      context.service.listReceipts(context.userId),
      context.service.listReturnReceipts(context.userId),
      context.service.listCachedIds(),
      listLocalAppointments(context.userId),
    ]);
    setState((current) => ({
      ...current,
      phase: "ready",
      today: context.service.today(),
      receipts,
      returnReceipts,
      cachedIds: new Set(cachedIds),
      appointments,
    }));
  }, []);

  const refresh = useCallback(async () => {
    const context = contextRef.current;
    if (!context) return;
    if (!navigator.onLine) {
      setState((current) => ({ ...current, showingCached: true }));
      return;
    }
    setState((current) => ({ ...current, refreshing: true }));
    try {
      const report = await context.service.refresh(context.userId);
      setState((current) => ({ ...current, showingCached: !report.ok }));
    } finally {
      setState((current) => ({ ...current, refreshing: false }));
      await reload();
    }
    // Pré-baixa os arquivos que faltam (sem travar a tela), exceto com economia de dados.
    if (!saveDataEnabled()) {
      void context.service
        .prefetchMissingBlobs(context.userId)
        .then((count) => (count > 0 ? reload() : undefined))
        .catch(() => undefined);
    }
  }, [reload]);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      let supabase: ReturnType<typeof createSupabaseBrowserClient>;
      try {
        supabase = createSupabaseBrowserClient();
      } catch {
        setState((current) => ({ ...current, phase: "unavailable" }));
        return;
      }
      const userId = await resolveOfflineUserId(async () => {
        const { data } = await supabase.auth.getSession();
        return data.session?.user.id ?? null;
      });
      if (cancelled) return;
      if (!userId) {
        setState((current) => ({ ...current, phase: "signed_out" }));
        return;
      }
      contextRef.current = { service: new ReceiptsService(createSupabaseReceiptsRepository(supabase)), userId };
      await reload();
      if (!cancelled) await refresh();
    }

    init().catch(() => {
      if (!cancelled) setState((current) => ({ ...current, phase: "unavailable" }));
    });

    const onOnline = () => void refresh();
    window.addEventListener("online", onOnline);
    return () => {
      cancelled = true;
      window.removeEventListener("online", onOnline);
    };
  }, [reload, refresh]);

  const createReceipt = useCallback(
    async (input: CreateReceiptInput, file: PreparedReceiptFile | null): Promise<ReceiptActionResult<LocalReceipt>> => {
      const context = contextRef.current;
      if (!context) return NOT_READY;
      const result = await context.service.createReceipt(context.userId, input, file);
      await reload();
      return result;
    },
    [reload],
  );

  const openReceipt = useCallback(
    async (id: string): Promise<ReceiptActionResult<OpenedReceipt>> => {
      const context = contextRef.current;
      if (!context) return NOT_READY;
      const result = await context.service.openReceipt(id);
      await reload();
      return result;
    },
    [reload],
  );

  const saveToDevice = useCallback(
    async (id: string): Promise<ReceiptActionResult<null>> => {
      const context = contextRef.current;
      if (!context) return NOT_READY;
      const result = await context.service.saveToDevice(id);
      await reload();
      return result;
    },
    [reload],
  );

  const deleteReceipt = useCallback(
    async (id: string): Promise<ReceiptActionResult<null>> => {
      const context = contextRef.current;
      if (!context) return NOT_READY;
      const result = await context.service.deleteReceipt(id);
      await reload();
      return result;
    },
    [reload],
  );

  return { state, refresh, createReceipt, openReceipt, saveToDevice, deleteReceipt };
}
