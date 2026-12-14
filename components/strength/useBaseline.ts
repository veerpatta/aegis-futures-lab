"use client";

import { useEffect, useState } from "react";
import { VERSION, windowFor, type Baseline, type Reading } from "@/lib/session-strength/model";
import type { ExpSymbol } from "@/lib/experiment/types";

import type { Bar } from "@/lib/types";
type RangeResponse = Baseline & { closing?: Reading; bars?: Bar[] };
const cache = new Map<string, Promise<RangeResponse>>();

export function useBaseline(symbol: ExpSymbol, day?: string, view?: "close" | "replay") {
  const key = day ? `${VERSION}:yahoo:${symbol}:${day}:${view ?? "base"}` : "";
  const [state, set] = useState<{ key: string; base: RangeResponse | null }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!key || !day) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const retry = () => setAttempt((n) => n + 1);
    const load =
      cache.get(key) ??
      fetch(`/api/session-strength?symbol=${symbol}&day=${day}${view ? "&view=" + view : ""}`).then(async (res) => {
        if (!res.ok) throw new Error();
        const base: RangeResponse = await res.json();
        if (base.day !== day || base.symbol !== symbol || base.source !== "yahoo" || base.version !== VERSION)
          throw new Error();
        if (view && base.closing?.through !== windowFor(day).end) throw new Error();
        if (view === "replay" && !base.bars?.length) throw new Error();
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
        if (live) {
          set({ key, base: null });
          // The final archived candle may arrive after the market window ends.
          if (view && attempt < 5) timer = setTimeout(retry, 60_000);
        }
      },
    );
    window.addEventListener("online", retry);
    return () => {
      live = false;
      clearTimeout(timer);
      window.removeEventListener("online", retry);
    };
  }, [key, day, symbol, attempt, view]);
  return {
    base: state?.key === key ? state.base : undefined,
    retry: () => {
      set(undefined);
      setAttempt((n) => n + 1);
    },
  };
}
