import type { ExpOverview, ExpTradeRow } from "@/lib/experiment/view";
import type { ExpSymbol } from "@/lib/experiment/types";
import { nyDateKey } from "@/lib/time/ny";
import {
  checkedBars,
  MAX_DELAY,
  shiftDay,
  windowFor,
  type Baseline,
  type Sample,
} from "@/lib/session-strength/model";
import { parallelAccounts } from "@/lib/session-strength/study";
import {
  atCutoff,
  opposed,
  periodAt,
  span,
  twinSkip,
  type Market,
  type Snapshot,
  type Strip,
  type Period,
} from "./readings";

export const HORIZONS = [5, 15, 30, 60] as const;
export type Order = ExpTradeRow & { recorded_at: string };
export type EdgeRow = {
  id: number;
  symbol: ExpSymbol;
  side: "LONG" | "SHORT";
  day: string;
  at: number;
  cutoff: number;
  ref: number | null;
  campaign: number;
  origin: Order["provenance"];
  period: Period;
  net: number;
  moves: (number | null)[];
  held: (boolean | null)[];
  snapshot: Snapshot | null;
  originalSkip: boolean;
  complete: boolean;
};
export type Frozen = { reading: Snapshot; saved: number };
type Config = Pick<ExpOverview, "experiment" | "risk">;
type Comparison = ReturnType<typeof parallelAccounts>;
export type Trial = {
  campaign: number;
  registered: number;
  starts: string;
  accepted: number;
  covered: number;
  skipped: number;
  pending: number;
  missed: number;
  avoided: number;
  status: "collecting" | "ready" | "incomplete" | "parity";
  comparison: Comparison | null;
  latest: { id: number; symbol: ExpSymbol; side: Order["side"]; time: number; skip: boolean | null }[];
};
export type LabReport = {
  version: string;
  updated: number;
  through: number;
  strips: Strip[];
  trial: Trial;
  edges: EdgeRow[];
};

export const seconds = (iso: string) => Date.parse(iso) / 1000;

function usable(r: Order) {
  const cutoff = seconds(r.info_cutoff),
    at = seconds(r.decided_at);
  return (
    r.mode === "live" &&
    r.provenance !== "synthetic" &&
    r.provenance !== "late" &&
    Number.isSafeInteger(cutoff) &&
    cutoff % 300 === 0 &&
    at >= cutoff &&
    at - cutoff <= MAX_DELAY &&
    nyDateKey(at) === r.session_key &&
    nyDateKey(cutoff) === r.session_key &&
    periodAt(r.session_key, cutoff) === periodAt(r.session_key, at) &&
    at <= windowFor(r.session_key).end
  );
}

// A recorded fill audit. Post-decision closes cannot influence the snapshot.
// Movement is in signed points, independent of account exits, size and fees.
export function edgeRow(r: Order, bars: Sample[], base: Baseline, now: number): EdgeRow {
  if (
    r.action !== "take" ||
    r.mode !== "live" ||
    r.provenance === "synthetic" ||
    r.position_status !== "closed" ||
    r.net === null ||
    !Number.isFinite(r.net)
  )
    throw Error("Expected a closed paper trade");
  const cutoff = seconds(r.info_cutoff),
    at = seconds(r.decided_at),
    day = r.session_key;
  const period = periodAt(day, cutoff),
    w = windowFor(day);
  const ref = r.ref_price;
  const ok = usable(r) && cutoff <= now;
  const candidate = ok ? atCutoff(r.symbol, day, period, cutoff, bars, base) : null;
  const snapshot = candidate?.last === ref ? candidate : null;
  const originalSkip = !!snapshot && period === "day" && opposed(r.side, snapshot);
  const current = checkedBars(bars, cutoff - 300, cutoff, 300);
  const zone = snapshot?.zone;
  const held: (boolean | null)[] = [];
  const end = span(day, period).end;
  const moves = HORIZONS.map((min) => {
    const last = cutoff + 60 * min;
    if (
      !ok ||
      !w.session ||
      w.expiry ||
      ref == null ||
      current.issue ||
      current.bars[0].close !== ref ||
      last > now ||
      last > w.end
    ) {
      held.push(null);
      return null;
    }
    const future = checkedBars(bars, cutoff, last, 300);
    if (future.issue) {
      held.push(null);
      return null;
    }
    held.push(
      zone && !zone.failed && last <= end
        ? !future.bars.some((b) => zone.side * (b.close - zone.far) <= -0.25)
        : null,
    );
    return (future.bars.at(-1)!.close - ref) * (r.side === "LONG" ? 1 : -1);
  });
  return {
    id: r.id,
    symbol: r.symbol,
    day,
    at,
    cutoff,
    ref,
    side: r.side,
    campaign: r.campaign,
    period,
    net: r.net,
    origin: r.provenance,
    moves,
    held,
    snapshot,
    originalSkip,
    // Leave time for delayed quotes or repairs before caching the reconstruction.
    complete: now >= Math.min(cutoff + 3600, w.end) + 86400,
  };
}

// Lock a fresh comparison at the first full learner day after registration.
// A reading must already exist when the delayed learner records its decision.
export function startDay(registered: number) {
  let day = nyDateKey(registered);
  if (registered >= span(day, "overnight").start) day = shiftDay(day, 1);
  for (let i = 0; i < 14; i++, day = shiftDay(day, 1)) if (windowFor(day).session) return day;
  throw Error("Missing session");
}
export function classify(r: Order, f: Frozen | undefined, registered: number): boolean | null {
  if (!f || r.action !== "take" || r.provenance !== "prospective" || !usable(r)) return null;
  const t = seconds(r.info_cutoff),
    created = seconds(r.recorded_at),
    s = f.reading;
  if (
    !Number.isFinite(created) ||
    !Number.isFinite(f.saved) ||
    t < registered ||
    f.saved < t ||
    f.saved > t + MAX_DELAY ||
    f.saved >= created ||
    created - t > 7200 ||
    s.through !== t ||
    s.day !== r.session_key ||
    s.period !== periodAt(s.day, t) ||
    s.symbol !== r.symbol ||
    s.last !== r.ref_price ||
    s.score == null ||
    !Number.isFinite(s.score) ||
    s.vwap == null ||
    !Number.isFinite(s.vwap) ||
    s.count < 25
  )
    return null;
  return twinSkip(r.side, s);
}
export function trial(
  settings: Config,
  orders: Order[],
  history: Market,
  frozen: Map<string, Frozen>,
  registered: number,
  through: number,
): Trial {
  const starts = startDay(registered);
  const accepted = orders
    .filter(
      (r) =>
        r.experiment_id === settings.experiment.id &&
        r.action === "take" &&
        r.mode === "live" &&
        r.provenance !== "synthetic" &&
        r.session_key >= starts &&
        seconds(r.decided_at) >= registered,
    )
    .sort((a, b) => a.id - b.id);
  const omit = new Set<number>();
  const calls = accepted.map((r) => {
    const skip = classify(r, frozen.get(r.symbol + ":" + seconds(r.info_cutoff)), registered);
    if (skip) omit.add(r.id);
    return { id: r.id, time: seconds(r.decided_at), symbol: r.symbol, side: r.side, skip };
  });
  const completed = accepted.filter((r) => windowFor(r.session_key).end <= through);
  const changed = completed.filter((r) => omit.has(r.id));
  const result: Trial = {
    campaign: settings.experiment.campaign,
    registered,
    starts,
    accepted: accepted.length,
    covered: calls.filter((c) => c.skip !== null).length,
    skipped: omit.size,
    pending: accepted.length - completed.length,
    latest: calls.slice(-8).reverse(),
    avoided: 0,
    missed: 0,
    status: "collecting",
    comparison: null,
  };
  if (!completed.length) return result;
  try {
    result.comparison = parallelAccounts(settings, completed, history, omit);
    result.status = "ready";
    result.avoided = changed.filter((r) => (r.net ?? 0) < 0).length;
    result.missed = changed.filter((r) => (r.net ?? 0) > 0).length;
  } catch (error) {
    result.status = error instanceof Error && error.message === "Parity" ? "parity" : "incomplete";
  }
  return result;
}
