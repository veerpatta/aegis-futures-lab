import { getNeon } from "@/lib/neon/client";
import type { ExpSymbol } from "@/lib/experiment/types";
import type { Bar } from "@/lib/types";
import { nyTimeToUnix } from "@/lib/time/ny";
import { DEFAULT_BAR_SOURCE } from "@/lib/data/source";
import { shiftDay, windowFor } from "./model";

// Group NY windows below the Data API page cap. The Time machine's existing
// window ends at 15:25, one bar short of the complete 72-bar study window.
export async function readSessions(symbol: ExpSymbol, first: string, last: string, executionDays = new Set<string>()) {
  const groups: string[][] = [];
  let size = 0;
  for (let day = first; day <= last; day = shiftDay(day, 1)) {
    const w = windowFor(day);
    if (!w.session) continue;
    const start = executionDays.has(day) ? nyTimeToUnix(day, 120) : w.start;
    const n = (w.end - start) / 300;
    if (!groups.length || size + n > 880) {
      groups.push([]);
      size = 0;
    }
    groups[groups.length - 1].push(`and(time.gte.${start},time.lt.${w.end})`);
    size += n;
  }
  const bars: Bar[] = [];
  for (let i = 0; i < groups.length; i += 3) {
    const pages = await Promise.all(
      groups.slice(i, i + 3).map(async (spans) => {
        const { data, error } = await getNeon()
          .from("bars_5m")
          .select("time,open,high,low,close")
          .eq("symbol", symbol)
          .eq("source", DEFAULT_BAR_SOURCE)
          .or(spans.join(","))
          .order("time", { ascending: true })
          .range(0, 999);
        if (error || !data || data.length >= 1000) throw new Error("Session archive unavailable");
        return data.map((b) => ({
          time: Number(b.time),
          open: Number(b.open),
          high: Number(b.high),
          low: Number(b.low),
          close: Number(b.close),
        }));
      }),
    );
    for (const page of pages) bars.push(...page);
  }
  return bars;
}
