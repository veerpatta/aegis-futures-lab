import type { ExpTradeRow } from "@/lib/experiment/view";
import { nyDateKey } from "@/lib/time/ny";
import { atClose, checkedBars, MAX_DELAY, VERSION, windowFor, type Baseline, type Sample } from "./model";

export type DecisionInput = Pick<
  ExpTradeRow,
  "symbol" | "session_key" | "decided_at" | "info_cutoff" | "provenance" | "mode" | "ref_price"
>;
export function decisionWindow(row: DecisionInput) {
  if ((row.symbol !== "MES" && row.symbol !== "MNQ") || row.mode === "synthetic" || row.provenance === "synthetic")
    return null;
  const cutoff = Date.parse(row.info_cutoff) / 1000,
    at = Date.parse(row.decided_at) / 1000;
  if (
    !Number.isFinite(cutoff) ||
    !Number.isFinite(at) ||
    cutoff % 300 ||
    cutoff > at ||
    at - cutoff > MAX_DELAY ||
    nyDateKey(at) !== row.session_key ||
    nyDateKey(cutoff) !== row.session_key
  )
    return null;
  const w = windowFor(row.session_key);
  return !w.session || w.expiry || cutoff < w.start + 300 || at > w.end ? null : { ...w, cutoff, at };
}

// Historical Yahoo rows have no first receipt. This is a reproducible *reconstruction*
// for practice, even when the underlying trade itself has prospective provenance.
export function reconstruct(row: DecisionInput, input: readonly Sample[], base: Baseline | null) {
  const w = decisionWindow(row);
  if (!w) return null;
  const checked = checkedBars(input, w.start, w.cutoff, 300);
  const bars = checked.bars;
  if (
    checked.issue ||
    row.ref_price == null ||
    bars.at(-1)?.close !== Number(row.ref_price) ||
    bars.some(
      (b) =>
        b.observedAt !== undefined &&
        (!Number.isFinite(b.observedAt) || b.observedAt > w.cutoff || b.observedAt < b.time + 300),
    )
  )
    return null;
  const valid =
    base && base.day === w.day && base.symbol === row.symbol && base.version === VERSION && base.source === "yahoo"
      ? base
      : null;
  const firstObserved = bars.every((b) => b.observedAt != null) ? Math.max(...bars.map((b) => b.observedAt!)) : null;
  return {
    version: VERSION,
    symbol: row.symbol,
    day: w.day,
    source: "yahoo",
    cutoff: w.cutoff,
    firstObserved,
    count: valid?.count ?? 0,
    evidence: "reconstruction" as const,
    bars,
    ...atClose(bars, valid),
  };
}
