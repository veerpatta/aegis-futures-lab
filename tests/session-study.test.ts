import { describe, expect, it } from "vitest";
import { EXP_RISK_V3 } from "@/lib/experiment/policy";
import type { ExpOverview, ExpTradeRow } from "@/lib/experiment/view";
import { shiftDay, windowFor } from "@/lib/session-strength/model";
import { practice } from "@/lib/session-strength/practice";
import { shuffleSkips, study } from "@/lib/session-strength/study";

const iso = (t: number) => new Date(t * 1000).toISOString();
const day = "2026-12-14",
  second = "2026-12-15";
const settings: Pick<ExpOverview, "experiment" | "risk"> = {
  experiment: {
    id: "fixture",
    lineage: "learner",
    campaign: 3,
    mode: "live",
    status: "active",
    status_reason: null,
    capital: 10000,
    started_at: "2026-12-01T00:00:00Z",
    data_label: "fixture",
    execution_clock: "delayed_market",
  },
  risk: EXP_RISK_V3,
};
const prior = Array.from({ length: 50 }, (_, i) => shiftDay(day, -i - 1)).flatMap((d) => {
  const w = windowFor(d);
  return !w.session
    ? []
    : Array.from({ length: 72 }, (_, i) => ({
        time: w.start + i * 300,
        open: 6100,
        high: 6112,
        low: 6088,
        close: 6101,
      }));
});
const example = practice("MES", "recovery").bars;
function session(d: string, win: boolean) {
  return Array.from({ length: 72 }, (_, i) => {
    const bar = { ...example[Math.min(i, 35)], time: windowFor(d).start + i * 300 };
    if (i === 0 && win) {
      bar.high = 6125;
      bar.open = 6120;
    }
    if (i === 14 && win) bar.low = 6109;
    if (i === 14 && !win) bar.high = 6127;
    return bar;
  });
}
function order(id: number, d: string, win: boolean) {
  const t = windowFor(d).start + 14 * 300;
  return {
    id,
    experiment_id: "fixture",
    symbol: "MES",
    side: "SHORT",
    session_key: d,
    mode: "live",
    provenance: "prospective",
    decided_at: iso(t),
    info_cutoff: iso(t),
    action: "take",
    ref_price: 6114.5,
    position_status: "closed",
    qty: 1,
    idea: {
      entry: 6114.5,
      stop: 6126.5,
      target: 6110,
      signalTs: t - 300,
      strategy: "fixture",
      tier: null,
      score: null,
      rr: null,
      regime: null,
    },
    fill_ts: iso(t),
    fill_price: 6114.25,
    exit_ts: iso(t + 300),
    exit_price: win ? 6110 : 6126.75,
    exit_reason: win ? "target" : "stop",
    fees: 2.4,
    cancel_reason: null,
    net: win ? 18.85 : -64.9,
  } as ExpTradeRow;
}
const orders = [order(1, day, false), order(2, second, true)];
const prices = { MES: [...prior, ...session(day, false), ...session(second, true)], MNQ: [] };

describe("read-only study", () => {
  it("matches the actual execution engine first and compares daily paths, costs and drawdowns", () => {
    const sample = study(settings, [...orders, { ...orders[0], id: 3, action: "skip" }], prices);
    expect(sample).toMatchObject({
      status: "ready",
      covered: 2,
      total: 2,
      skipped: 1,
      result: {
        control: -46.05,
        filtered: 18.85,
        avoided: 1,
        missed: 0,
        change: 64.9,
        originalDrop: 64.9,
        filteredDrop: 0,
        days: [
          { day, difference: 64.9 },
          { day: second, difference: 0 },
        ],
        alternatives: 1,
      },
    });
    expect(study(settings, orders.slice().reverse(), prices)).toEqual(sample);
  });
  it("counts missed winners and leaves missing data and late decisions alone", () => {
    const alt = session(day, true);
    alt[0] = example[0];
    const one = order(1, day, true);
    expect(study(settings, [one], { MES: [...prior, ...alt], MNQ: [] })).toMatchObject({
      skipped: 1,
      result: { control: 18.85, filtered: 0, missed: 1, avoided: 0, random: null },
    });
    expect(study(settings, [one], { MES: alt, MNQ: [] })).toMatchObject({
      covered: 0,
      skipped: 0,
      result: { change: 0 },
    });
    expect(study(settings, [{ ...one, provenance: "late" }], { MES: [...prior, ...alt], MNQ: [] })).toMatchObject({
      late: 1,
      skipped: 0,
      result: { change: 0 },
    });
  });
  it("does not show a partial account when any fill, fee, net, execution day or risk version differs", () => {
    for (const patch of [{ net: 0 }, { fill_price: 6100 }, { fees: 0 }, { exit_ts: orders[0].decided_at }, { qty: 2 }])
      expect(study(settings, [{ ...orders[0], ...patch }], prices)).toMatchObject({ status: "parity", result: null });
    expect(study(settings, orders, { ...prices, MES: prices.MES.slice(0, -1) })).toMatchObject({
      status: "incomplete",
      result: null,
    });
    expect(study({ ...settings, risk: { ...EXP_RISK_V3, version: "unknown" } }, orders, prices).result).toBeNull();
    expect(study(settings, [], prices).status).toBe("empty");
  });
  it("keeps every shuffled skip in the right market, side, hour and method", () => {
    const first = orders[0];
    const rows: ExpTradeRow[] = orders.concat([
      { ...first, id: 3, symbol: "MNQ" },
      { ...first, id: 4, side: "LONG" },
      { ...first, id: 5, idea: { ...first.idea!, strategy: "other" } },
      { ...first, id: 6, decided_at: iso(windowFor(day).start + 7200) },
    ]);
    const masks = shuffleSkips(rows, new Set([1, 3]), 123);
    expect(masks).toHaveLength(99);
    expect(masks.every((m) => m.size === 2 && m.has(3) && (m.has(1) || m.has(2)))).toBe(true);
    expect(masks.some((m) => m.has(2))).toBe(true);
    expect(masks).toEqual(shuffleSkips(rows, new Set([1, 3]), 123));
  });
});
