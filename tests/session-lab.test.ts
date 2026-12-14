import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { clockIn } from "@/lib/time/zones";
import { EXP_RISK_V3 } from "@/lib/experiment/policy";
import { windowFor, shiftDay } from "@/lib/session-strength/model";
import { practice } from "@/lib/session-strength/practice";
import {
  atCutoff,
  span,
  orderFlow,
  strip,
  sessionBase,
  twinSkip,
  normalRange,
  periodAt,
} from "@/lib/session-lab/readings";
import { classify, edgeRow, startDay, trial, type Order } from "@/lib/session-lab/report";

const demo = practice("MES", "recovery");
const base = { ...demo.base, source: "yahoo" as const };
const day = base.day,
  { start, end } = windowFor(day);
const t = start + 14 * 300,
  registered = span(day, "overnight").start - 600;
const bars = Array.from({ length: 72 }, (_, i) => {
  const b = { ...demo.bars[Math.min(i, 35)], time: start + i * 300, volume: 100 };
  if (i === 14) b.high = 6127;
  return b;
});
const iso = (sec: number) => new Date(sec * 1000).toISOString();
const row = {
  id: 44,
  experiment_id: "lab",
  campaign: 3,
  session_key: day,
  action: "take",
  symbol: "MES",
  side: "SHORT",
  mode: "live",
  provenance: "prospective",
  decided_at: iso(t),
  info_cutoff: iso(t),
  recorded_at: iso(t + 2400),
  ref_price: 6114.5,
  position_status: "closed",
  qty: 1,
  fill_price: 6114.25,
  fill_ts: iso(t),
  exit_price: 6126.75,
  exit_ts: iso(t + 300),
  exit_reason: "stop",
  cancel_reason: null,
  fees: 2.4,
  net: -64.9,
  idea: { entry: 6114.5, stop: 6126.5, target: 6110, signalTs: t - 300, strategy: "fixture" },
} as Order;
const snap = atCutoff("MES", day, "day", t, bars, base)!;
const frozen = { reading: snap, saved: t + 600 };
const settings = {
  experiment: {
    id: "lab",
    mode: "live" as const,
    campaign: 3,
    lineage: "learner",
    capital: 10000,
    status: "active" as const,
    status_reason: null,
    started_at: "2026-11-12T05:00:00Z",
    data_label: "fixture",
    execution_clock: "delayed_market" as const,
  },
  risk: EXP_RISK_V3,
};

describe("separate session clocks and averages", () => {
  it("uses the learner open, resets at 09:30, and handles holidays, summer time and expiry", () => {
    expect(clockIn(span(day, "overnight").start, "IST")).toBe("12:30");
    expect(clockIn(span("2026-07-08", "overnight").start, "IST")).toBe("11:30");
    expect(periodAt(day, start - 300)).toBe("overnight");
    expect(periodAt(day, start)).toBe("day");
    expect(span("2026-11-27", "day").end - span("2026-11-27", "day").start).toBe(3.5 * 3600);
    expect(startDay(registered)).toBe(day);
    expect(startDay(start)).toBe("2026-12-15");
    expect(startDay(windowFor("2026-11-25").start)).toBe("2026-11-27");
    expect(strip("MES", "day", windowFor("2026-12-18").start, [], base).status).toBe("expiry");
  });
  it("uses 90 complete early bars and 72 daytime bars with no cross-window borrowing", () => {
    const history = new Map<string, typeof bars>();
    for (let i = 1; i <= 50; i++) {
      const d = shiftDay(day, -i);
      const early = Array.from({ length: 90 }, (_, i) => ({
        time: span(d, "overnight").start + i * 300,
        open: 400,
        low: 390,
        high: 420,
        close: 410,
        volume: 100,
      }));
      history.set(d, [...early, ...bars.map((b) => ({ ...b, time: b.time - start + windowFor(d).start }))]);
    }
    expect(sessionBase("MES", day, "overnight", history).mean).toBe(30);
    expect(sessionBase("MES", day, "day", history).mean).toBe(normalRange(day, "day", bars));
    expect(normalRange("2026-12-11", "overnight", history.get("2026-12-11")!.slice(1))).toBeNull();
    const early = history.get("2026-12-11")!;
    expect(
      atCutoff("MES", "2026-12-11", "overnight", early[89].time, early, { ...base, day: "2026-12-11" })?.last,
    ).toBe(410);
    expect(atCutoff("MES", day, "day", start, bars, base)).toBeNull();
  });
  it("flags gaps, stale prices and incomplete volume", () => {
    expect(atCutoff("MES", day, "day", t, bars.slice(1), base)).toBeNull();
    expect(atCutoff("MES", day, "day", t, bars, { ...base, source: "sample" })).toBeNull();
    expect(
      atCutoff(
        "MES",
        day,
        "day",
        t,
        bars.map((b) => ({ ...b, volume: 0 })),
        base,
      )?.vwap,
    ).toBeNull();
    expect(
      atCutoff("MES", day, "day", t, [{ ...bars[0], volume: undefined }, ...bars.slice(1)], base)?.vwap,
    ).toBeNull();
    expect(strip("MES", "day", t + 1201, bars.slice(0, 14), base).status).toBe("stale");
  });
});

describe("the frozen rule", () => {
  it("computes typical-price VWAP, counts visits once and never uses later candles", () => {
    expect(snap.vwap).toBeCloseTo(bars.slice(0, 14).reduce((n, b) => n + (b.high + b.low + b.close) / 3, 0) / 14);
    expect(twinSkip("SHORT", snap)).toBe(true);
    expect(twinSkip("LONG", snap)).toBe(false);
    expect(twinSkip("SHORT", { ...snap, vwap: null })).toBe(false);
    expect(twinSkip("SHORT", { ...snap, vwap: snap.last })).toBe(false);
    expect(twinSkip("SHORT", { ...snap, score: 0 })).toBe(false);
    expect(atCutoff("MES", day, "day", t, bars.slice(0, 14), base)).toEqual(snap);
    const zoneBars = bars.slice(0, 14);
    for (const low of [6108, 6109, 6114, 6109, 6104]) {
      zoneBars.push({
        time: start + zoneBars.length * 300,
        open: 6115,
        high: 6118,
        low,
        close: low === 6104 ? 6104 : 6115,
        volume: 100,
      });
    }
    expect(
      [15, 16, 17, 18, 19].map((n) => atCutoff("MES", day, "day", start + n * 300, zoneBars, base)!.zone!.visits),
    ).toEqual([1, 1, 1, 2, 2]);
    expect(atCutoff("MES", day, "day", start + 19 * 300, zoneBars, base)!.zone!.failed).toBe(true);
    expect(twinSkip("SHORT", atCutoff("MES", day, "day", start + 15 * 300, zoneBars, base)!)).toBe(false);
  });
  it("rejects stale, late, revised, mismatched, replay and post-decision snapshots", () => {
    expect(classify(row, frozen, registered)).toBe(true);
    for (const patch of [
      { provenance: "replay" },
      { mode: "synthetic" },
      { action: "skip" },
      { recorded_at: iso(t + 300) },
      { ref_price: 6114 },
      { symbol: "MNQ" },
    ]) {
      expect(classify({ ...row, ...patch } as Order, frozen, registered)).toBeNull();
    }
    expect(classify({ ...row, recorded_at: iso(frozen.saved) }, frozen, registered)).toBeNull();
    expect(classify(row, undefined, registered)).toBeNull();
    expect(classify(row, { ...frozen, saved: t + 1201 }, registered)).toBeNull();
    expect(classify(row, frozen, t + 1)).toBeNull();
    expect(atCutoff("MES", day, "day", t, [{ ...bars[0], revised: true }, ...bars.slice(1)], base)).toBeNull();
  });
  it("never manufactures book data from candles", () => {
    const x = { time: t, source: "vendor", buys: 6, sells: 4, bid: 50, ask: 30, received: t + 400 };
    const y = { ...x, time: t + 300, received: t + 750 };
    expect(snap.flow).toBeNull();
    expect(orderFlow([x, y], t, t + 600, t + 750)).toEqual({ cvd: 4, imbalance: 0.25, source: "vendor" });
    for (const patch of [
      { time: t },
      { received: t + 800 },
      { buys: -1 },
      { source: "other" },
      { ask: 0, bid: 0 },
    ]) {
      expect(orderFlow([x, { ...y, ...patch }], t, t + 600, t + 750)).toBeNull();
    }
  });
});

describe("outcomes and independent accounts", () => {
  it("reports only complete checkpoints, in trade direction, with separate block survival", () => {
    const a = edgeRow(row, bars, base, t + 600);
    expect(a.moves).toEqual([6114.5 - bars[14].close, null, null, null]);
    expect(a.held).toEqual([true, null, null, null]);
    expect(a.originalSkip).toBe(true);
    expect(
      edgeRow(
        row,
        bars.filter((_, i) => i !== 15),
        base,
        end,
      ).moves,
    ).toEqual(a.moves);
    expect(edgeRow({ ...row, ref_price: 1 }, bars, base, end).moves.every((m) => m === null)).toBe(true);
    expect(edgeRow(row, bars, base, end).snapshot).toEqual(a.snapshot);
    expect(() => edgeRow({ ...row, position_status: "cancelled" }, bars, base, end)).toThrow();
    const invalid = bars.map((b, i) => (i === 15 ? { ...b, low: 6104, close: 6104 } : b));
    expect(edgeRow(row, invalid, base, end).held).toEqual([true, false, false, false]);
  });
  it("replays matching costs under both sets of limits and refuses to publish partial results", () => {
    const run = (r: Order, tape = bars, through = end, include = true) =>
      trial(
        settings,
        [r],
        { MES: tape, MNQ: [] },
        new Map(include ? [[`MES:${t}`, frozen]] : []),
        registered,
        through,
      );
    expect(run(row)).toMatchObject({
      accepted: 1,
      covered: 1,
      skipped: 1,
      avoided: 1,
      comparison: { original: { net: -64.9, closed: 1 }, twin: { net: 0, closed: 0 }, change: 64.9 },
    });
    expect(run(row, bars, end, false)).toMatchObject({ covered: 0, skipped: 0, comparison: { change: 0 } });
    expect(run(row, bars, t)).toMatchObject({ pending: 1, status: "collecting", comparison: null });
    expect(run({ ...row, net: -60 })).toMatchObject({ status: "parity", comparison: null });
    expect(run(row, bars.slice(0, 71))).toMatchObject({ status: "incomplete", comparison: null });
    expect(run({ ...row, action: "skip" })).toMatchObject({ accepted: 0, comparison: null });
    expect(run({ ...row, experiment_id: "other" })).toMatchObject({ accepted: 0, comparison: null });
  });
  it("keeps the publisher isolated and never exposes private tables", () => {
    const job = readFileSync("scripts/session-lab/publish.ts", "utf8");
    expect(job).not.toMatch(/(?:INSERT INTO|UPDATE|DELETE FROM) public\.(?!session_lab)/i);
    expect(job).toContain("DEFAULT_BAR_SOURCE");
    const migration = readFileSync("db/migrations/20261214_paper_lab.sql", "utf8");
    expect(migration).toContain("ENABLE ROW LEVEL SECURITY");
    expect(migration).not.toMatch(/GRANT [^;]*aegis_private/);
    expect(migration).toContain("saved_at := clock_timestamp()");
  });
});
