"use client";

import { useEffect, useState } from "react";
import { VERSION, type Baseline } from "@/lib/session-strength/model";
import type { ExpSymbol } from "@/lib/experiment/types";

const cache = new Map<string, Promise<Baseline>>();

export function useBaseline(symbol: ExpSymbol, day?: string) {
  const key = day ? `${VERSION}:yahoo:${symbol}:${day}` : "";
  const [state, set] = useState<{ key: string; base: Baseline | null }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!key || !day) return;
    let live = true;
    const retry = () => setAttempt((n) => n + 1);
    const load =
      cache.get(key) ??
      fetch(`/api/session-strength?symbol=${symbol}&day=${day}`).then(async (res) => {
        if (!res.ok) throw new Error();
        const base: Baseline = await res.json();
        if (base.day !== day || base.symbol !== symbol || base.source !== "yahoo" || base.version !== VERSION)
          throw new Error();
        return base;
      });
    cache.set(key, load);
    if (cache.size > 80) cache.delete(cache.keys().next().value!);
    load.then(
      (base) => {
        if (live) set({ key, base });
      },
      () => {
        if (cache.get(key) === load) cache.delete(key);
        if (live) set({ key, base: null });
      },
    );
    window.addEventListener("online", retry);
    return () => {
      live = false;
      window.removeEventListener("online", retry);
    };
  }, [key, day, symbol, attempt]);
  return {
    base: state?.key === key ? state.base : undefined,
    retry: () => {
      set(undefined);
      setAttempt((n) => n + 1);
    },
  };
}
