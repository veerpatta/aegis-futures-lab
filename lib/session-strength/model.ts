import type { Bar } from "@/lib/types";
import type { ExpSymbol } from "@/lib/experiment/types";
import { earlyCloseMinuteNy, holidayFor, isMarketHoliday } from "@/lib/market/holidays";
import { isQuarterlyExpiryDay } from "@/lib/data/roll-fill";
import { nyDateKey, nyTimeToUnix, NY_SESSION_START_MIN, NY_SESSION_END_MIN } from "@/lib/time/ny";

export const ENABLED = process.env.NEXT_PUBLIC_SESSION_STRENGTH !== "off";
export const VERSION = "session-strength-20261214-v1";
export const SYMBOLS = ["MES", "MNQ"] as const;
export const MAX_DELAY = 20 * 60;
// Closed minutes change at :00. The strict delay limit can expire at :01.
export const freshnessClock = (time: number) => Math.floor(time / 60) * 60 + (time % 60 === 0 ? 0 : 1);
export const TICK = 0.25; // MES and MNQ only
export type Side = 1 | -1;
export type Sample = Bar & { observedAt?: number; revised?: boolean; contract?: string };
export interface Baseline {
  day: string;
  symbol: ExpSymbol;
  version: string;
  source: "yahoo" | "sample";
  count: number;
  mean: number | null;
}
export type Issue = "warming" | "missing" | "gap" | "roll" | "late" | "closed" | "closing" | "revision";
export type Reading = { open: number; up: number; down: number; move: number; through: number };
export interface MinuteSummary {
  day: string;
  closed: boolean;
  issue: Issue | null;
  reading: Reading | null;
}
export interface Block {
  side: Side;
  origin: number;
  confirmed: number;
  near: number;
  far: number;
  invalid: number;
  touch: number | null;
  failure: number | null;
}
export interface Level {
  side: Side;
  price: number;
  confirmed: number;
  first: number;
  second: number;
}

export const shiftDay = (day: string, days: number) =>
  new Date(Date.parse(day + "T12:00:00Z") + days * 86400000).toISOString().slice(0, 10);

export function windowFor(day: string) {
  const weekday = new Date(day + "T12:00:00Z").getUTCDay();
  const session = weekday > 0 && weekday < 6 && !isMarketHoliday(day);
  const end = Math.min(NY_SESSION_END_MIN, earlyCloseMinuteNy(day) ?? NY_SESSION_END_MIN);
  const start = nyTimeToUnix(day, NY_SESSION_START_MIN);
  return { day, session, start, end: start + (end - NY_SESSION_START_MIN) * 60, expiry: isQuarterlyExpiryDay(day) };
}

export function displayWindow(now: number) {
  const day = nyDateKey(now);
  for (let i = 0; i < 14; i++) {
    const w = windowFor(shiftDay(day, -i));
    if (w.session && now >= w.start) return { ...w, closed: now >= w.end };
  }
  return null;
}

export function validPrice(b: Bar) {
  return (
    [b.open, b.high, b.low, b.close].every((p) => Number.isFinite(p) && p > 0 && Number.isInteger(p / TICK)) &&
    b.high >= Math.max(b.open, b.close) &&
    b.low <= Math.min(b.open, b.close)
  );
}

export function checkedBars(input: readonly Sample[], start: number, through: number, step: 60 | 300) {
  const bad = (issue: Issue) => ({ issue, bars: [] as Sample[] });
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(through) ||
    through <= start ||
    through - start > 86400 ||
    start % step ||
    through % step
  )
    return bad("missing");
  const byTime = new Map<number, Sample>();
  let contract: string | undefined;
  for (const b of input) {
    if (!Number.isSafeInteger(b.time)) return bad("gap");
    if (b.time < start || b.time + step > through) continue;
    if (b.revised) return bad("revision");
    if (b.time % step || !validPrice(b)) return bad("gap");
    if (b.contract && contract && b.contract !== contract) return bad("roll");
    contract = b.contract ?? contract;
    const prev = byTime.get(b.time);
    if (prev && (prev.open !== b.open || prev.high !== b.high || prev.low !== b.low || prev.close !== b.close))
      return bad("revision");
    if (!prev || (b.observedAt ?? Infinity) < (prev.observedAt ?? Infinity)) byTime.set(b.time, b);
  }
  if (!byTime.size) return bad("missing");
  const bars: Sample[] = [];
  for (let t = start; t < through; t += step) {
    const b = byTime.get(t);
    if (!b) return bad("gap");
    bars.push(b);
  }
  return { issue: null, bars };
}

export function readMove(bars: readonly Bar[], step: 60 | 300): Reading | null {
  if (!bars.length) return null;
  const open = bars[0].open,
    last = bars[bars.length - 1];
  return {
    open,
    through: last.time + step,
    move: last.close - open,
    up: Math.max(...bars.map((b) => b.high)) - open,
    down: open - Math.min(...bars.map((b) => b.low)),
  };
}

export function strength(reading?: Reading | null, base?: Baseline | null) {
  if (
    !reading ||
    !base ||
    base.version !== VERSION ||
    !Number.isInteger(base.count) ||
    base.count < 25 ||
    !base.mean ||
    !Number.isFinite(base.mean) ||
    base.mean <= 0
  )
    return null;
  const { up, down, move } = reading;
  if (![up, down, move].every(Number.isFinite) || up < 0 || down < 0 || move > up || move < -down) return null;
  return (up > 2 * down && move > 0) || (down > 2 * up && move < 0) ? move / base.mean : 0;
}

export function historyRange(day: string, bars: readonly Sample[]) {
  const w = windowFor(day);
  if (!w.session || holidayFor(day) || w.expiry) return null;
  const valid = checkedBars(bars, w.start, w.end, 300);
  const m = readMove(valid.bars, 300);
  return m && valid.bars.length === 72 && m.up + m.down > 0 ? m.up + m.down : null;
}

export function baseline(symbol: ExpSymbol, day: string, ranges: ReadonlyMap<string, number | null>): Baseline {
  const first = shiftDay(day, -50);
  let sum = 0,
    count = 0;
  for (const [key, value] of ranges) {
    if (key >= first && key < day && value && value > 0 && Number.isFinite(value)) {
      sum += value;
      count++;
    }
  }
  return { day, symbol, source: "yahoo", version: VERSION, count, mean: count >= 25 ? sum / count : null };
}

export function byDay(bars: readonly Sample[]) {
  const result = new Map<string, Sample[]>();
  for (const b of bars) {
    const key = nyDateKey(b.time);
    const day = result.get(key) ?? [];
    day.push(b);
    result.set(key, day);
  }
  return result;
}

export function rangesFor(bars: readonly Sample[]) {
  return new Map([...byDay(bars)].map(([day, list]) => [day, historyRange(day, list)]));
}

// A later aligned minute is the close witness. A wall-clock tick alone never finalizes a price.
export function minuteSession(input: readonly Sample[], now: number): MinuteSummary & { bars: Bar[]; minutes: Bar[] } {
  const w = displayWindow(now);
  const empty = (issue: Issue) => ({
    day: w?.day ?? "",
    closed: !!w?.closed,
    issue,
    reading: null,
    bars: [] as Bar[],
    minutes: [] as Bar[],
  });
  if (!w) return empty("closed");
  if (w.expiry) return empty("roll");
  if (now < w.start + 300) return empty("warming");
  const last = input.reduce(
    (end, b) =>
      b.time <= now &&
      b.time >= w.start &&
      b.time % 60 === 0 &&
      validPrice(b) &&
      !b.revised &&
      (b.observedAt === undefined || b.observedAt <= now)
        ? Math.max(b.time, end)
        : end,
    0,
  );
  if (!last) return empty("missing");
  const through = Math.min(last, w.end);
  if (!w.closed && now - through > MAX_DELAY) return empty("late");
  if (through < w.start + 300) return empty("warming");
  if (w.closed && through < w.end) return empty(now - through > MAX_DELAY ? "gap" : "closing");
  const checked = checkedBars(input, w.start, through, 60);
  if (checked.issue) return empty(checked.issue);
  if (checked.bars.some((b) => b.observedAt !== undefined && (!Number.isFinite(b.observedAt) || b.observedAt > now)))
    return empty("late");
  const bars: Bar[] = [];
  for (let i = 0; i + 5 <= checked.bars.length; i += 5) {
    const five = checked.bars.slice(i, i + 5);
    bars.push({
      time: five[0].time,
      open: five[0].open,
      close: five[4].close,
      high: Math.max(...five.map((b) => b.high)),
      low: Math.min(...five.map((b) => b.low)),
    });
  }
  return {
    day: w.day,
    closed: w.closed,
    issue: null,
    reading: readMove(checked.bars, 60),
    bars,
    minutes: checked.bars,
  };
}

export function summary(input: readonly Sample[], now: number): MinuteSummary {
  const { day, closed, issue, reading } = minuteSession(input, now);
  return { day, closed, issue, reading };
}

export function firstBlock(bars: readonly Bar[]): Block | null {
  let block: Block | null = null;
  for (let i = 6; i < bars.length; i++) {
    const b = bars[i],
      end = b.time + 300;
    if (block) {
      if ((b.close - block.invalid) * block.side <= 0) {
        block.failure = end;
        break;
      }
      if (block.touch === null && b.low <= Math.max(block.near, block.far) && b.high >= Math.min(block.near, block.far))
        block.touch = end;
      continue;
    }
    const prior = bars.slice(i - 6, i);
    const ranges = prior.map((p) => p.high - p.low).sort((a, b) => a - b);
    const median = (ranges[2] + ranges[3]) / 2;
    if (median <= 0 || Math.abs(b.close - b.open) < 1.5 * median) continue;
    const side =
      b.close > b.open && b.close >= Math.max(...prior.map((p) => p.high)) + TICK
        ? 1
        : b.close < b.open && b.close <= Math.min(...prior.map((p) => p.low)) - TICK
          ? -1
          : 0;
    if (!side) continue;
    const src = prior
      .slice(-3)
      .reverse()
      .find((p) => side * (p.close - p.open) < 0);
    if (!src) continue;
    const near = side > 0 ? src.high : src.low,
      far = side > 0 ? src.low : src.high;
    block = {
      side,
      near,
      far,
      invalid: far - side * TICK,
      origin: src.time,
      confirmed: end,
      touch: null,
      failure: null,
    };
  }
  return block;
}

export function repeated(bars: readonly Bar[], side: Side): Level | null {
  const value = (b: Bar) => (side === 1 ? b.high : -b.low);
  const peaks: number[] = [];
  let level: Level | null = null;
  for (let i = 2; i + 2 < bars.length; i++) {
    const peak = value(bars[i]);
    if (![-2, -1, 1, 2].every((k) => value(bars[i + k]) < peak)) continue;
    const prev = [...peaks].reverse().find((j) => Math.abs(peak - value(bars[j])) <= 2 * TICK);
    if (prev !== undefined) {
      const outer = Math.max(peak, value(bars[prev]));
      if (bars.slice(prev + 1, i).every((b) => value(b) <= outer))
        level = {
          side,
          first: bars[prev].time,
          second: bars[i].time,
          price: outer * side,
          confirmed: bars[i + 2].time + 300,
        };
    }
    peaks.push(i);
  }
  if (!level) return null;
  const { confirmed, price } = level;
  return bars.some((b) => b.time >= confirmed && value(b) > price * side) ? null : level;
}

export function atClose(bars: Bar[], base: Baseline | null) {
  const reading = readMove(bars, 300);
  const block = firstBlock(bars);
  return {
    reading,
    score: strength(reading, base),
    block,
    levels: [repeated(bars, 1), repeated(bars, -1)].filter((l): l is Level => l !== null),
  };
}

export function veto(side: "LONG" | "SHORT", view: ReturnType<typeof atClose>) {
  const { score, block } = view;
  return (
    !!block &&
    block.failure === null &&
    score !== null &&
    score * block.side > 0 &&
    block.side !== (side === "LONG" ? 1 : -1)
  );
}
