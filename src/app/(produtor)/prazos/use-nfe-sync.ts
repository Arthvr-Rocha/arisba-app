"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CreateNfeRecordInput } from "@/domain/schemas";
import type { LocalNfeRecord } from "@/lib/offline/db";
import { createSupabaseNfeRepository } from "@/lib/offline/nfe-repository";
import { resolveOfflineUserId } from "@/lib/offline/session-user";
import { NfeSyncService, type CreateNfeResult } from "@/lib/offline/sync";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export type NfeScreenPhase = "loading" | "ready" | "signed_out" | "unavailable";

export interface NfeSyncState {
  phase: NfeScreenPhase;
  records: LocalNfeRecord[];
  pendingOperations: number;
  syncing: boolean;
  /** Última sincronização terminou por falta de rede. */
  waitingNetwork: boolean;
}

/** Estado e ações da tela de prazos: lê do IndexedDB e sincroniza quando há rede. */
export function useNfeSync() {
  const [state, setState] = useState<NfeSyncState>({
    phase: "loading",
    records: [],
    pendingOperations: 0,
    syncing: false,
    waitingNetwork: false,
  });
  const contextRef = useRef<{ service: NfeSyncService; userId: string } | null>(null);

  const reload = useCallback(async () => {
    const context = contextRef.current;
    if (!context) return;
    const [records, pendingOperations] = await Promise.all([
      context.service.listNfeRecords(context.userId),
      context.service.pendingOperationsCount(),
    ]);
    setState((current) => ({ ...current, phase: "ready", records, pendingOperations }));
  }, []);

  const syncNow = useCallback(async () => {
    const context = contextRef.current;
    if (!context || !navigator.onLine) {
      setState((current) => ({ ...current, waitingNetwork: true }));
      return;
    }
    setState((current) => ({ ...current, syncing: true }));
    try {
      const flush = await context.service.flushNfeSyncQueue();
      const pull = flush.stoppedRetryable ? null : await context.service.pullNfeRecords(context.userId);
      setState((current) => ({ ...current, waitingNetwork: flush.stoppedRetryable || pull?.ok === false }));
    } finally {
      setState((current) => ({ ...current, syncing: false }));
      await reload();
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
      contextRef.current = { service: new NfeSyncService(createSupabaseNfeRepository(supabase)), userId };
      await reload();
      if (!cancelled && navigator.onLine) await syncNow();
    }

    init().catch(() => {
      if (!cancelled) setState((current) => ({ ...current, phase: "unavailable" }));
    });

    const onOnline = () => void syncNow();
    window.addEventListener("online", onOnline);
    return () => {
      cancelled = true;
      window.removeEventListener("online", onOnline);
    };
  }, [reload, syncNow]);

  const afterMutation = useCallback(async () => {
    await reload();
    if (navigator.onLine) void syncNow();
  }, [reload, syncNow]);

  const createRecord = useCallback(
    async (input: CreateNfeRecordInput): Promise<CreateNfeResult> => {
      const context = contextRef.current;
      if (!context) return { ok: false, message: "Entre novamente para cadastrar notas.", fieldErrors: {} };
      const result = await context.service.createNfeRecord(context.userId, input);
      if (result.ok) await afterMutation();
      return result;
    },
    [afterMutation],
  );

  const markReturned = useCallback(
    async (id: string) => {
      await contextRef.current?.service.markNfeReturned(id);
      await afterMutation();
    },
    [afterMutation],
  );

  const removeRecord = useCallback(
    async (id: string) => {
      await contextRef.current?.service.deleteNfeRecord(id);
      await afterMutation();
    },
    [afterMutation],
  );

  return { state, syncNow, createRecord, markReturned, removeRecord };
}
