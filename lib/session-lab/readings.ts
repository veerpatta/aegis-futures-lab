import { holidayFor } from "@/lib/market/holidays";
import { nyDateKey, nyTimeToUnix } from "@/lib/time/ny";
import type { ExpSymbol } from "@/lib/experiment/types";
import {
  baseline,
  checkedBars,
  firstBlock,
  MAX_DELAY,
  readMove,
  shiftDay,
  strength,
  windowFor,
  type Baseline,
  type Block,
  type Sample,
} from "@/lib/session-strength/model";

// The earlier session starts when the learner may first consider an idea.
// Each session has its own open, price history, volume and first block.
export const LAB = "paper-lab-20261214-v1";
export const PERIODS = ["overnight", "day"] as const;
export type Period = (typeof PERIODS)[number];
export type Market = Record<ExpSymbol, Sample[]>;
export type Depth = {
  time: number;
  buys: number;
  sells: number;
  bid: number;
  ask: number;
  received: number;
  source: string;
};
export type Flow = { cvd: number; imbalance: number; source: string };
export type Zone = { side: 1 | -1; near: number; far: number; visits: number; confirmed: number; failed: boolean };
export type Snapshot = {
  symbol: ExpSymbol;
  day: string;
  period: Period;
  through: number;
  last: number;
  move: number;
  score: number | null;
  count: number;
  vwap: number | null;
  zone: Zone | null;
  flow: Flow | null;
  base: number | null;
};
export type Strip = {
  symbol: ExpSymbol;
  period: Period;
  day: string;
  status: "waiting" | "delayed" | "closed" | "gap" | "stale" | "expiry";
  reading: Snapshot | null;
  trace: number[];
};

export function span(day: string, period: Period) {
  const w = windowFor(day);
  return period === "day" ? w : { ...w, start: nyTimeToUnix(day, 120), end: w.start };
}
export function periodAt(day: string, cutoff: number) {
  // The last overnight print can describe the completed early session, but
  // a trade at the cash open waits for a day candle.
  return cutoff < windowFor(day).start ? ("overnight" as const) : ("day" as const);
}
export function displayDay(now: number, period: Period) {
  const today = nyDateKey(now);
  for (let i = 0; i < 14; i++) {
    const w = span(shiftDay(today, -i), period);
    if (w.session && w.start <= now) return w.day;
  }
  throw Error("No recent session");
}

export function normalRange(day: string, period: Period, input: Sample[]) {
  const w = span(day, period);
  if (!w.session || w.expiry || holidayFor(day)) return null;
  const checked = checkedBars(input, w.start, w.end, 300);
  if (checked.issue || checked.bars.length !== (period === "day" ? 72 : 90)) return null;
  const move = readMove(checked.bars, 300);
  return move && move.up + move.down > 0 ? move.up + move.down : null;
}

export function sessionBase(symbol: ExpSymbol, day: string, period: Period, history: Map<string, Sample[]>) {
  const ranges = new Map<string, number | null>();
  for (let i = 1; i <= 50; i++) {
    const prev = shiftDay(day, -i);
    const bars = history.get(prev);
    if (bars) ranges.set(prev, normalRange(prev, period, bars));
  }
  return baseline(symbol, day, ranges);
}

function zone(block: Block | null, bars: Sample[]): Zone | null {
  if (!block) return null;
  let visits = 0,
    inside = false;
  const { side, near, far, confirmed, failure } = block;
  for (const b of bars) {
    if (b.time < confirmed) continue;
    if (failure !== null && b.time + 300 >= failure) break;
    const hit = b.low <= Math.max(near, far) && b.high >= Math.min(near, far);
    if (hit && !inside) visits++;
    inside = hit;
  }
  return { side, near, far, confirmed, visits, failed: failure !== null };
}

// Only externally classified prints and displayed book quantities qualify.
// A gap, a mixed vendor or a stale/malformed snapshot withholds both figures.
export function orderFlow(input: Depth[], start: number, through: number, asOf: number): Flow | null {
  const tape = input
    .filter((x) => x.time >= start && x.time + 300 <= through && x.received <= asOf)
    .sort((a, b) => a.time - b.time);
  const end = tape.at(-1);
  if (!end || !end.source || tape.length * 300 !== through - start || end.ask + end.bid <= 0) return null;
  let cvd = 0;
  for (const [i, x] of tape.entries()) {
    if (
      x.time !== start + i * 300 ||
      x.source !== end.source ||
      x.received < x.time + 300 ||
      x.received > x.time + 300 + MAX_DELAY ||
      ![x.buys, x.sells, x.bid, x.ask].every((n) => Number.isSafeInteger(n) && n >= 0)
    )
      return null;
    cvd += x.buys - x.sells;
  }
  return { cvd, imbalance: (end.bid - end.ask) / (end.bid + end.ask), source: end.source };
}

export function atCutoff(
  symbol: ExpSymbol,
  day: string,
  period: Period,
  through: number,
  input: Sample[],
  base: Baseline,
  flow: Depth[] = [],
  asOf = through,
): Snapshot | null {
  const w = span(day, period);
  if (
    !w.session ||
    w.expiry ||
    through > w.end ||
    through > w.start + 86400 ||
    through > asOf ||
    base.symbol !== symbol ||
    base.source !== "yahoo" ||
    base.day !== day
  )
    return null;
  const { bars, issue } = checkedBars(input, w.start, through, 300);
  const m = readMove(bars, 300);
  if (
    issue ||
    !m ||
    bars.some(
      (b) =>
        b.observedAt !== undefined &&
        (!Number.isFinite(b.observedAt) || b.observedAt > asOf || b.observedAt < b.time + 300),
    )
  )
    return null;
  let weighted = 0,
    volume = 0,
    valid = true;
  for (const b of bars) {
    const v = b.volume;
    if (v == null || !Number.isSafeInteger(v) || v < 0) {
      valid = false;
      break;
    }
    weighted += ((b.high + b.low + b.close) / 3) * v;
    volume += v;
  }
  return {
    symbol,
    day,
    period,
    through,
    last: bars.at(-1)!.close,
    move: m.move,
    score: strength(m, base),
    count: base.count,
    base: base.mean,
    vwap: valid && volume > 0 ? weighted / volume : null,
    zone: zone(firstBlock(bars), bars),
    flow: orderFlow(flow, w.start, through, asOf),
  };
}

export function opposed(side: "LONG" | "SHORT", s: Snapshot) {
  const z = s.zone;
  return !!z && !z.failed && s.score !== null && z.side * s.score > 0 && z.side !== (side === "LONG" ? 1 : -1);
}

// One fixed hypothesis. No picking thresholds, outcomes, or signals after the fact.
export function twinSkip(side: "LONG" | "SHORT", s: Snapshot) {
  return opposed(side, s) && s.zone?.visits === 0 && s.vwap !== null && s.zone.side * (s.last - s.vwap) > 0;
}

export function strip(
  symbol: ExpSymbol,
  period: Period,
  now: number,
  input: Sample[],
  base: Baseline,
  flow: Depth[] = [],
): Strip {
  const day = displayDay(now, period),
    w = span(day, period);
  const empty: Strip = { symbol, day, period, status: "waiting", reading: null, trace: [] };
  if (w.expiry) return { ...empty, status: "expiry" };
  const end = Math.min(now, w.end);
  const through = input.reduce(
    (t, b) => (b.time >= w.start && b.time + 300 <= end ? Math.max(t, b.time + 300) : t),
    0,
  );
  if (!through) return { ...empty, status: end - w.start > MAX_DELAY ? "gap" : "waiting" };
  const reading = atCutoff(symbol, day, period, through, input, base, flow, now);
  if (!reading || (now > w.end + MAX_DELAY && through !== w.end)) return { ...empty, status: "gap" };
  const status = through === w.end ? "closed" : now - through > MAX_DELAY ? "stale" : "delayed";
  const bars = checkedBars(input, w.start, through, 300).bars;
  return { ...empty, status, reading, trace: [bars[0].open, ...bars.map((b) => b.close)] };
}
